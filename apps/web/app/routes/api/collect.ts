import {
  type IntakeAnswer,
  type IntakeProblem,
  type ListenReport,
  MAX_REQUEST_BYTES,
  type ProblemKind,
  type ProblemReason,
  correctedTime,
  parseMessage,
  parseRequest,
  utcDay,
} from "@form-at/data/intake";
import { addToIntakeDay, countProblems, readIntakeDay } from "@form-at/data/intakeProblems";
import { readStoredListenIds, storeListen } from "@form-at/data/listens";
import { createFileRoute } from "@tanstack/react-router";
import { readKnownSetIds } from "~/data/sets";
import { insertEvent, validate as validateAction } from "./event";
import { insertVisitSource, validate as validateArrival } from "./visit-source";

// Stores what a phone sends so that a copy changes nothing: a listen keeps its
// largest total, and an action or an arrival is stored once for its id. The
// phone sends again whatever isn't named in `stored` or `refused`, so:
//   - `stored` is only said of what is in the database;
//   - `refused` only of what will never be stored;
//   - anything that failed this time is `failed`, and a request where nothing
//     else happened answers 503.
// What is refused or held back is counted by day, kind and reason, without
// keeping any of it.

/** The new listens stored in a UTC day; over it a new listen waits for another day. */
const MAX_NEW_LISTENS_A_DAY = 20_000;
/** The same, for listens of sets the server doesn't know. */
const MAX_NEW_UNKNOWN_LISTENS_A_DAY = 1_000;

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/** Counts a request's problems. Counting never changes the answer. */
async function count(db: D1Database, now: number, problems: Map<string, number>): Promise<void> {
  const list: IntakeProblem[] = [...problems].map(([key, total]) => {
    const [kind, reason] = key.split("/") as [ProblemKind, ProblemReason];
    return { kind, reason, count: total };
  });
  await countProblems(db, utcDay(now), list).catch(() => {});
}

export async function answerCollect(
  request: Request,
  db: D1Database | undefined,
  now: number,
): Promise<Response> {
  if (!db) return new Response(null, { status: 503 });

  const problems = new Map<string, number>();
  const problem = (kind: ProblemKind, reason: ProblemReason, times = 1) =>
    problems.set(`${kind}/${reason}`, (problems.get(`${kind}/${reason}`) ?? 0) + times);

  // A body that didn't arrive whole isn't a bad request: the phone sends again.
  const text = await request.text().catch(() => null);
  if (text === null) return new Response(null, { status: 503 });
  const tooBig = new TextEncoder().encode(text).length > MAX_REQUEST_BYTES;
  let raw: unknown = null;
  try {
    raw = tooBig ? null : JSON.parse(text);
  } catch {
    // Not JSON: refused below.
  }
  const intake = parseRequest(raw);
  if (!intake) {
    problem("request", tooBig ? "too_long" : "malformed");
    await count(db, now, problems);
    return new Response(null, { status: 400 });
  }

  const answer: IntakeAnswer = { stored: [], refused: [], failed: [], refusedWithoutId: 0 };
  const at = (happenedAt: number) => correctedTime({ happenedAt, sentAt: intake.sentAt, now });
  const country = (request as unknown as { cf?: { country?: string } }).cf?.country ?? "unknown";

  const messages = [];
  for (const rawMessage of intake.messages) {
    const parsed = parseMessage(rawMessage);
    if (parsed.ok) {
      messages.push(parsed.message);
      continue;
    }
    problem(parsed.kind, parsed.reason);
    if (parsed.id === null) answer.refusedWithoutId += 1;
    else answer.refused.push(parsed.id);
  }

  // What the listens need read first. When it can't be read, none is stored:
  // a listen is never taken for new, or its set for unknown, on a guess.
  const reports = messages.filter((message): message is ListenReport => message.kind === "listen");
  const day = utcDay(now);
  const before =
    reports.length === 0
      ? null
      : await Promise.all([
          readStoredListenIds(db, [...new Set(reports.map((report) => report.id))]),
          readIntakeDay(db, day),
          readKnownSetIds(
            db,
            reports.map((report) => report.setId),
          ),
        ]).catch(() => null);
  const storedIds = before?.[0] ?? new Set<string>();
  let newListens = 0;
  let newUnknownListens = 0;

  for (const message of messages) {
    try {
      if (message.kind === "listen") {
        if (!before) {
          problem("listen", "failed");
          answer.failed.push(message.id);
          continue;
        }
        const [, dayCounts, knownSets] = before;
        const isNew = !storedIds.has(message.id);
        const isUnknown = !knownSets.has(message.setId);
        if (
          isNew &&
          (dayCounts.newListens + newListens >= MAX_NEW_LISTENS_A_DAY ||
            (isUnknown &&
              dayCounts.newUnknownListens + newUnknownListens >= MAX_NEW_UNKNOWN_LISTENS_A_DAY))
        ) {
          problem("listen", "over_daily_limit");
          answer.failed.push(message.id);
          continue;
        }
        await storeListen(db, {
          id: message.id,
          setId: message.setId,
          setTitle: message.setTitle,
          setArtist: message.setArtist,
          country,
          startedAt: at(message.happenedAt),
          lastListenedAt: at(message.lastListenedAt),
          listenedSeconds: message.listenedSeconds,
          endPosition: message.endPosition,
          seq: message.seq,
          isSaved: message.isSaved,
          appVersion: intake.appVersion,
          receivedAt: now,
        });
        if (isNew) {
          storedIds.add(message.id);
          newListens += 1;
          if (isUnknown) newUnknownListens += 1;
        }
        answer.stored.push({ id: message.id, seq: message.seq });
        continue;
      }

      if (message.kind === "action") {
        const body = await validateAction(message.action, db);
        if (body) {
          await insertEvent(db, body, at(message.happenedAt), message.id);
          answer.stored.push({ id: message.id, seq: null });
        } else {
          problem("action", "not_kept");
          answer.refused.push(message.id);
        }
        continue;
      }

      const source = await validateArrival(message.arrival, db);
      if (source) {
        await insertVisitSource(db, source, at(message.happenedAt), message.id);
        answer.stored.push({ id: message.id, seq: null });
      } else {
        problem("arrival", "not_kept");
        answer.refused.push(message.id);
      }
    } catch {
      problem(message.kind, "failed");
      answer.failed.push(message.id);
    }
  }

  // If this write fails the day counts fewer new listens than it stored: the
  // ceilings are a guard, not a count.
  if (newListens > 0) {
    await addToIntakeDay(db, day, { newListens, newUnknownListens }).catch(() => {});
  }
  if (intake.failedTries > 0) problem("request", "failed_tries", intake.failedTries);
  await count(db, now, problems);

  const nothingElse =
    answer.stored.length === 0 && answer.refused.length === 0 && answer.refusedWithoutId === 0;
  return json(answer, answer.failed.length > 0 && nothingElse ? 503 : 200);
}

// A plain route and not a server function: the service worker sends to it too,
// and it must never be answered from a cache.
export const Route = createFileRoute("/api/collect")({
  server: {
    handlers: {
      POST: ({ request, context }) => {
        const cf = (context as unknown as Record<string, unknown>).cloudflare as
          | { env: { DB: D1Database } }
          | undefined;
        return answerCollect(request, cf?.env?.DB, Date.now());
      },
    },
  },
});
