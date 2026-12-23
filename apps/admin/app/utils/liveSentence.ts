import type { Live } from "~/data/live";
import { type Part, plain, plural, strong } from "./overviewSentences";

/** "12 seconds ago", "1 minute ago", "3 hours ago", "2 days ago". */
export function fmtAgo(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const [count, unit] =
    seconds < 60
      ? [seconds, "second"]
      : seconds < 3600
        ? [Math.floor(seconds / 60), "minute"]
        : seconds < 86_400
          ? [Math.floor(seconds / 3600), "hour"]
          : [Math.floor(seconds / 86_400), "day"];
  return `${count} ${plural(count, unit, `${unit}s`)} ago`;
}

/** What is going on, `nowMs` being the current time on the server's clock. */
export function liveSentence(now: Live["now"], nowMs: number): Part[] {
  if (!now) return [plain("What is going on now couldn't be read.")];
  const { goingOn, lastStoredAt } = now;
  if (lastStoredAt === null) return [plain("Nothing has been listened to yet.")];
  const ago = strong(fmtAgo(nowMs - lastStoredAt));
  if (goingOn === 0) {
    return [plain("Nobody is listening right now. The last listen was stored "), ago, plain(".")];
  }
  return [
    strong(`${goingOn} ${plural(goingOn, "listen", "listens")}`),
    plain(` ${plural(goingOn, "is", "are")} going on now. The last one was stored `),
    ago,
    plain("."),
  ];
}

/** "12 min" under an hour, "2.4 h" from there on. */
export function fmtListened(seconds: number): string {
  return seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`;
}
