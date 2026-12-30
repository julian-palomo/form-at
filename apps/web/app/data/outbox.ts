// What this device has listened and the server hasn't confirmed yet. A report
// is written here first and deleted when the server names it as stored or
// refused, when the server refuses the request that holds it alone, or once
// it has been kept 30 days, so a lost connection, a closed
// app or a failing server costs a repeat, never the listen. One entry per listen, overwritten by its newest
// report.
//
// IndexedDB through `idb`, shared by the page and the service worker, like
// `beacon-queue.ts`: the page sends on its own events, and the worker's
// Background Sync sends the same store after the page has closed, where the
// browser has it. Nothing the page calls throws: without storage a report is
// lost.

import type { IntakeAnswer, ListenReport } from "@form-at/data/intake";
import { type DBSchema, type IDBPDatabase, openDB } from "idb";

type OutboxEntry = {
  /** The listen's id. */
  id: string;
  report: ListenReport;
  /** When this listen was first written here. */
  keptSince: number;
};

interface OutboxDB extends DBSchema {
  reports: { key: string; value: OutboxEntry };
  meta: { key: string; value: number };
}

const DB_NAME = "outbox-v1";
const FAILED_TRIES = "failedTries";
/** The server takes 50 messages and 32 KB a request; 25 reports stay under both. */
const BATCH = 25;
const MAX_ROUNDS = 10;
const MAX_KEPT_MS = 30 * 24 * 60 * 60 * 1000;

/** Background Sync's tag. Must match the `sync` handler in `sw.ts`. */
export const SEND_OUTBOX_TAG = "send-outbox";

declare const __APP_VERSION__: string | undefined;
const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : null;

let dbPromise: Promise<IDBPDatabase<OutboxDB>> | null = null;

function openOutbox(): Promise<IDBPDatabase<OutboxDB>> {
  dbPromise ??= openDB<OutboxDB>(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore("reports", { keyPath: "id" });
      db.createObjectStore("meta");
    },
  });
  return dbPromise;
}

/** A test gives each case its own database. */
export function forgetOutboxForTests(): void {
  dbPromise = null;
  sending = null;
}

/** Keeps a listen's newest report until the server has it. */
export async function putReport(report: ListenReport): Promise<void> {
  try {
    const db = await openOutbox();
    const tx = db.transaction("reports", "readwrite");
    const existing = await tx.store.get(report.id);
    await tx.store.put({ id: report.id, report, keptSince: existing?.keptSince ?? Date.now() });
    await tx.done;
  } catch {
    // No storage: the report is lost.
  }
}

/**
 * Counts something that went wrong on this device before a request was made,
 * so the server hears of it with the next one.
 */
export async function noteFailedTry(): Promise<void> {
  try {
    const db = await openOutbox();
    await db.put("meta", ((await db.get("meta", FAILED_TRIES)) ?? 0) + 1, FAILED_TRIES);
  } catch {
    // No storage to count in.
  }
}

/** What is kept, oldest first. */
export async function readOutbox(): Promise<OutboxEntry[]> {
  try {
    const entries = await (await openOutbox()).getAll("reports");
    return entries.sort((a, b) => a.keptSince - b.keptSince || a.id.localeCompare(b.id));
  } catch {
    return [];
  }
}

/** Deletes an entry unless a newer report was written since `seq` was sent. */
async function forget(db: IDBPDatabase<OutboxDB>, id: string, seq: number | null): Promise<void> {
  const tx = db.transaction("reports", "readwrite");
  const entry = await tx.store.get(id);
  if (entry && (seq === null || entry.report.seq === seq)) await tx.store.delete(id);
  await tx.done;
}

const isAnswer = (value: unknown): value is IntakeAnswer => {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return Array.isArray(v.stored) && Array.isArray(v.refused) && Array.isArray(v.failed);
};

type Sent = "emptied" | "kept" | "refused" | "no answer";

/** One request. Deletes what the server stored or refused. */
async function sendBatch(db: IDBPDatabase<OutboxDB>, entries: OutboxEntry[]): Promise<Sent> {
  const failedTries = (await db.get("meta", FAILED_TRIES)) ?? 0;
  let answer: unknown = null;
  let status = 0;
  try {
    const response = await fetch("/api/collect", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sentAt: Date.now(),
        appVersion: APP_VERSION,
        failedTries,
        messages: entries.map((entry) => entry.report),
      }),
    });
    status = response.status;
    answer = await response.json().catch(() => null);
  } catch {
    // No connection.
  }
  if (status === 400) return "refused";
  if (!isAnswer(answer)) {
    await db.put("meta", failedTries + 1, FAILED_TRIES);
    return "no answer";
  }
  await db.put("meta", 0, FAILED_TRIES);
  const sentSeq = new Map(entries.map((entry) => [entry.id, entry.report.seq]));
  let deleted = 0;
  for (const { id, seq } of answer.stored) {
    if (sentSeq.get(id) !== seq) continue;
    await forget(db, id, seq);
    deleted += 1;
  }
  for (const id of answer.refused) {
    if (!sentSeq.has(id)) continue;
    await forget(db, id, sentSeq.get(id) ?? null);
    deleted += 1;
  }
  return deleted === entries.length ? "emptied" : "kept";
}

async function registerSync(): Promise<void> {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.ready;
    if ("sync" in registration) await registration.sync.register(SEND_OUTBOX_TAG);
  } catch {
    // No Background Sync: the page sends on its next event.
  }
}

async function sendAll(): Promise<void> {
  const db = await openOutbox();
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const now = Date.now();
    const entries = [];
    for (const entry of await readOutbox()) {
      if (now - entry.keptSince > MAX_KEPT_MS) await forget(db, entry.id, null);
      else entries.push(entry);
    }
    const batch = entries.slice(0, BATCH);
    if (batch.length === 0) return;
    let sent = await sendBatch(db, batch);
    if (sent === "refused") {
      // The request was refused whole: send each entry alone to find the one
      // at fault. An entry refused alone is dropped only when the server took
      // another one in the same way, which shows the way of asking is sound.
      // Otherwise all are kept: the fault may be in the request, and an entry
      // kept for nothing is dropped after 30 days.
      const refusedAlone = [];
      let answered = 0;
      sent = "emptied";
      for (const entry of batch) {
        const alone = await sendBatch(db, [entry]);
        if (alone === "refused") refusedAlone.push(entry);
        else if (alone === "no answer") sent = alone;
        else {
          answered += 1;
          if (alone !== "emptied") sent = alone;
        }
      }
      if (answered === 0) sent = sent === "emptied" ? "kept" : sent;
      else for (const entry of refusedAlone) await forget(db, entry.id, entry.report.seq);
    }
    if (sent !== "emptied") {
      void registerSync();
      return;
    }
  }
}

let sending: Promise<void> | null = null;

/**
 * Sends what is kept, 25 entries a request, until it is empty or a request
 * leaves something behind. One at a time in a page: a call made meanwhile
 * runs after the one going on.
 */
export function sendOutbox(): Promise<void> {
  const run = (sending ?? Promise.resolve()).then(() => sendAll()).catch(() => {});
  sending = run;
  void run.then(() => {
    if (sending === run) sending = null;
  });
  return run;
}

/**
 * For the service worker's `sync`: sends what is kept, and fails while
 * something is left, so the browser tries again later.
 */
export async function syncOutbox(): Promise<void> {
  await sendOutbox();
  if ((await readOutbox()).length > 0) throw new Error("outbox not empty");
}
