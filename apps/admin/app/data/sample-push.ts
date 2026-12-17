// Sample push results for the page with no D1 outside Cloudflare (local dev,
// e2e): one push of every kind the page has words for.
import type { PushResult } from "./push-opens";

/** The sample page's device count. */
export const SAMPLE_DEVICE_COUNT = 42;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function samplePushResults(now: Date): PushResult[] {
  const base = {
    sentByEmail: "sample@example.com",
    failedCount: 0,
    deadRemovedCount: 0,
    measure: "yes",
    open: false,
    hours: 48,
  } as const;
  const ago = (ms: number) => now.getTime() - ms;
  return [
    {
      ...base,
      sentAt: ago(6 * HOUR_MS),
      title: "Tickets for 005 are out",
      sentCount: 41,
      open: true,
      hours: 6,
      pushOpens: 7,
      listensAfter: 3,
      listensBefore: 2,
    },
    {
      ...base,
      sentAt: ago(5 * DAY_MS),
      title: "New set: hubey at 004",
      sentCount: 40,
      failedCount: 1,
      deadRemovedCount: 1,
      pushOpens: 12,
      listensAfter: 9,
      listensBefore: 5,
    },
    {
      ...base,
      sentAt: ago(9 * DAY_MS),
      title: "Listen back to 004",
      sentCount: 39,
      measure: "other-tag",
      pushOpens: null,
      listensAfter: 6,
      listensBefore: 6,
    },
    {
      ...base,
      sentAt: ago(12 * DAY_MS),
      title: "Photos from the night",
      sentCount: 39,
      measure: "outside-link",
      pushOpens: null,
      listensAfter: 2,
      listensBefore: 4,
    },
    {
      ...base,
      sentAt: ago(16 * DAY_MS),
      title: "A push nobody received",
      sentCount: 0,
      failedCount: 3,
      pushOpens: 0,
      listensAfter: 1,
      listensBefore: 1,
    },
    {
      ...base,
      sentAt: ago(20 * DAY_MS),
      title: "Doors at 11",
      sentCount: 38,
      measure: "untagged",
      pushOpens: null,
      listensAfter: 4,
      listensBefore: 3,
    },
    {
      ...base,
      sentAt: ago(24 * DAY_MS),
      title: "Form:at 004 this Saturday",
      sentCount: 36,
      measure: "no-link",
      pushOpens: null,
      listensAfter: 8,
      listensBefore: 3,
    },
  ];
}
