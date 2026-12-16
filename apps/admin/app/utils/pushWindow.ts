import { SITE_HOSTS } from "~/utils/pushUrl";

const HOUR_MS = 3_600_000;
/** How long after a push its push opens and listens are counted. */
export const PUSH_WINDOW_HOURS = 48;
const WINDOW_MS = PUSH_WINDOW_HOURS * HOUR_MS;

const hourOf = (ms: number) => Math.floor(ms / HOUR_MS) * HOUR_MS;

export type PushWindow = {
  /** Push opens: arrivals are stored by the hour, so these are whole hours. */
  opensFromMs: number;
  opensToMs: number;
  /** Listens after the push run from the send itself to here. */
  listensToMs: number;
  /** Listens before it: the same length of time, ending at the send. */
  beforeFromMs: number;
  /** Neither the 48 hours nor the next push has ended it yet. */
  open: boolean;
  /** The length the listens are counted over, in whole hours, at least 1. */
  hours: number;
};

/**
 * The time a push is measured over: 48 hours from the send, or up to the next
 * push when that comes first. An arrival tagged `push` belongs to the latest
 * push before it whose link stores such arrivals, so push opens end at
 * `nextTaggedSentAt`, the next push of that kind, and run on past one that
 * stores none. They start at the hour the send falls in and end on an hour,
 * so one arrival is never counted for two pushes.
 */
export function pushWindow(
  sentAt: number,
  nextSentAt: number | null,
  nowMs: number,
  nextTaggedSentAt: number | null,
): PushWindow {
  const opensFromMs = hourOf(sentAt);
  const closesAt = Math.min(sentAt + WINDOW_MS, nextSentAt ?? Number.POSITIVE_INFINITY);
  const open = nowMs < closesAt;
  const listensToMs = Math.min(closesAt, nowMs);
  const length = listensToMs - sentAt;
  return {
    opensFromMs,
    opensToMs: Math.min(
      opensFromMs + WINDOW_MS,
      nextTaggedSentAt === null ? Number.POSITIVE_INFINITY : hourOf(nextTaggedSentAt),
    ),
    listensToMs,
    beforeFromMs: sentAt - length,
    open,
    hours: Math.max(1, Math.round(length / HOUR_MS)),
  };
}

export type LinkMeasure = "yes" | "no-link" | "outside-link" | "untagged" | "other-tag";

/**
 * Whether a tap on a push with this link stores an arrival tagged `push`:
 * only a link that leads to the site and carries that tag does.
 */
export function linkMeasure(url: string | null): LinkMeasure {
  if (!url) return "no-link";
  let parsed: URL;
  try {
    if (url.startsWith("/") && !url.startsWith("//")) {
      parsed = new URL(url, `https://${SITE_HOSTS[0]}`);
    } else {
      parsed = new URL(url);
    }
  } catch {
    return "outside-link";
  }
  if (!SITE_HOSTS.includes(parsed.hostname)) return "outside-link";
  const tag = parsed.searchParams.get("ref");
  if (tag === null) return "untagged";
  return tag === "push" ? "yes" : "other-tag";
}
