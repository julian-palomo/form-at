// The messages a phone sends to `POST /api/collect`, and how the server reads
// them. A phone can't know whether a message arrived, so it sends again: every
// message has an id, and a listen's says its running total, so a second copy
// changes nothing. No database here.

/** One request: up to `MAX_MESSAGES`, all sent at the same moment. */
export type IntakeRequest = {
  /** The phone's clock when it sent the request. */
  sentAt: number;
  /** The build that sent it. */
  appVersion: string | null;
  /** The requests that got no usable answer since the last one that did. */
  failedTries: number;
  messages: unknown[];
};

/** "This listen has reached this total": the whole state of a listen, each time. */
export type ListenReport = {
  kind: "listen";
  id: string;
  /** When the listen started, on the phone's clock: the same in every report of it. */
  happenedAt: number;
  /** The moment of this report, on the phone's clock. */
  lastListenedAt: number;
  setId: string;
  setTitle: string;
  setArtist: string;
  listenedSeconds: number;
  endPosition: number | null;
  isSaved: boolean;
  /** The report's number within its listen; a later report has a larger one. */
  seq: number;
};

/** `action` is the body `/api/event` takes, checked by that endpoint's rules. */
export type ActionMessage = { kind: "action"; id: string; happenedAt: number; action: unknown };

/** `arrival` is the body `/api/visit-source` takes, checked by that endpoint's rules. */
export type ArrivalMessage = { kind: "arrival"; id: string; happenedAt: number; arrival: unknown };

export type IntakeMessage = ListenReport | ActionMessage | ArrivalMessage;

export type IntakeAnswer = {
  /** Stored, or already there: the phone may forget it. `seq` is the message's own. */
  stored: { id: string; seq: number | null }[];
  /** Will never be stored: the phone forgets it. */
  refused: string[];
  /** Not stored this time: the phone keeps it and sends it again. */
  failed: string[];
  refusedWithoutId: number;
};

export type ProblemKind = "listen" | "action" | "arrival" | "request";

/**
 * Why something wasn't stored. `not_kept` is a message the app's rules leave
 * out, such as an action that isn't on the list. The others are times storing
 * went wrong: `failed` is a message whose read or write threw, `failed_tries`
 * a request the phone got no usable answer to, and what either held may have
 * been stored on a later try.
 */
export type ProblemReason =
  | "malformed"
  | "too_long"
  | "not_kept"
  | "over_daily_limit"
  | "failed"
  | "failed_tries";

export type IntakeProblem = { kind: ProblemKind; reason: ProblemReason; count: number };

export const MAX_MESSAGES = 50;
export const MAX_REQUEST_BYTES = 32 * 1024;
const MAX_TEXT = 200;
const MAX_LISTEN_SECONDS = 24 * 60 * 60;
const MAX_SEQ = 1_000_000;
const MAX_FAILED_TRIES = 100;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const ID = /^[A-Za-z0-9-]{1,64}$/;

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw);
const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

/**
 * A moment on the phone's clock, moved to the server's by how far the two were
 * apart when the request was sent. One that lands in the future, or over 30
 * days back, becomes the arrival.
 */
export function correctedTime(times: { happenedAt: number; sentAt: number; now: number }): number {
  const corrected = Math.round(times.happenedAt + (times.now - times.sentAt));
  return corrected > times.now || corrected < times.now - MAX_AGE_MS ? times.now : corrected;
}

/** The UTC day of a moment, `YYYY-MM-DD`. */
export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** A request, or null when the body isn't one or holds over `MAX_MESSAGES`. */
export function parseRequest(raw: unknown): IntakeRequest | null {
  if (!isRecord(raw) || !isTime(raw.sentAt) || !Array.isArray(raw.messages)) return null;
  if (raw.messages.length > MAX_MESSAGES) return null;
  const version = raw.appVersion ?? null;
  if (version !== null && (!isText(version) || version.length > MAX_TEXT)) return null;
  const tries = isTime(raw.failedTries) ? Math.floor(raw.failedTries) : 0;
  return {
    sentAt: raw.sentAt,
    appVersion: version,
    failedTries: Math.min(Math.max(tries, 0), MAX_FAILED_TRIES),
    messages: raw.messages,
  };
}

type Parsed =
  | { ok: true; message: IntakeMessage }
  | { ok: false; id: string | null; kind: ProblemKind; reason: "malformed" | "too_long" };

/** A message, or why it is refused, with its id and kind when it has them. */
export function parseMessage(raw: unknown): Parsed {
  if (!isRecord(raw)) return { ok: false, id: null, kind: "request", reason: "malformed" };
  const id = typeof raw.id === "string" && ID.test(raw.id) ? raw.id : null;
  const kind =
    raw.kind === "listen" || raw.kind === "action" || raw.kind === "arrival" ? raw.kind : "request";
  const refused = (reason: "malformed" | "too_long"): Parsed => ({ ok: false, id, kind, reason });
  if (id === null || kind === "request" || !isTime(raw.happenedAt)) return refused("malformed");
  const happenedAt = raw.happenedAt;
  if (kind === "action") return { ok: true, message: { kind, id, happenedAt, action: raw.action } };
  if (kind === "arrival") {
    return { ok: true, message: { kind, id, happenedAt, arrival: raw.arrival } };
  }

  const { setId, setTitle, setArtist, listenedSeconds, seq, lastListenedAt, isSaved } = raw;
  const endPosition = raw.endPosition ?? null;
  if (
    !isText(setId) ||
    !isText(setTitle) ||
    !isText(setArtist) ||
    !isTime(lastListenedAt) ||
    !isTime(listenedSeconds) ||
    listenedSeconds < 0 ||
    typeof seq !== "number" ||
    !Number.isInteger(seq) ||
    seq < 0 ||
    typeof isSaved !== "boolean" ||
    (endPosition !== null && (!isTime(endPosition) || endPosition < 0))
  ) {
    return refused("malformed");
  }
  if (
    setId.length > MAX_TEXT ||
    setTitle.length > MAX_TEXT ||
    setArtist.length > MAX_TEXT ||
    listenedSeconds > MAX_LISTEN_SECONDS ||
    (endPosition !== null && endPosition > MAX_LISTEN_SECONDS) ||
    seq > MAX_SEQ
  ) {
    return refused("too_long");
  }
  return {
    ok: true,
    message: {
      kind,
      id,
      happenedAt,
      lastListenedAt,
      setId,
      setTitle,
      setArtist,
      listenedSeconds: Math.floor(listenedSeconds),
      endPosition: endPosition === null ? null : Math.floor(endPosition),
      isSaved,
      seq,
    },
  };
}
