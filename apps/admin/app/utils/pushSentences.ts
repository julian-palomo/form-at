// The Push page's words: the answer to its question, one line per push for
// its push opens and one for its listens, and the note on how to read them.
// A push whose opens cannot be counted gets its reason, never a figure.
import type { PushMeasure, PushResult } from "~/data/push-opens";
import { type Part, plain, plural, strong } from "~/utils/overviewSentences";
import { PUSH_WINDOW_HOURS } from "~/utils/pushWindow";

const hoursOf = (hours: number) => `${hours} ${plural(hours, "hour", "hours")}`;
const listens = (count: number) => `${count} ${plural(count, "listen", "listens")}`;
const pushOpens = (count: number) => `${count} ${plural(count, "push open", "push opens")}`;
const devices = (count: number) => `${count} ${plural(count, "device", "devices")}`;

const REASONS: Record<Exclude<PushMeasure, "yes">, string> = {
  "no-link": "sent without a link, before every push carried a tag",
  untagged: "sent before links were tagged",
  "outside-link": "its link leads outside the site",
  "other-tag": "its link already carries another tag",
  "same-hour": "another push was sent within the hour",
};

function listensParts(result: PushResult): Part[] {
  const span = hoursOf(result.hours);
  if (result.listensAfter === result.listensBefore) {
    return [
      plain("As many listens started after it as before: "),
      strong(String(result.listensAfter)),
      plain(` in each ${span}.`),
    ];
  }
  return [
    plain(
      `${result.listensAfter > result.listensBefore ? "More" : "Fewer"} listens started after it: `,
    ),
    strong(String(result.listensAfter)),
    plain(` in the ${span} after, against `),
    strong(String(result.listensBefore)),
    plain(` in the ${span} before.`),
  ];
}

/** Answers "Do pushes bring people back?" from the latest push fully measured. */
export function pushAnswer(results: PushResult[] | null): Part[] {
  if (results === null) return [plain("Push results couldn't be read just now.")];
  if (results.length === 0) return [plain("No push sent yet.")];
  const measured = results.find((r) => r.measure === "yes" && !r.open && r.pushOpens !== null);
  if (measured?.pushOpens != null) {
    return [
      plain("The last push measured was opened "),
      strong(`${measured.pushOpens} ${plural(measured.pushOpens, "time", "times")}`),
      plain(", and it reached "),
      strong(devices(measured.sentCount)),
      plain(". "),
      ...listensParts(measured),
    ];
  }
  const running = results.find((r) => r.measure === "yes" && r.open && r.pushOpens !== null);
  if (running?.pushOpens != null) {
    return [
      plain(`The last push is still inside its ${PUSH_WINDOW_HOURS} hours: `),
      strong(pushOpens(running.pushOpens)),
      plain(" so far."),
    ];
  }
  return [
    plain(
      `No push can be measured yet. The next one shows here once its ${PUSH_WINDOW_HOURS} hours are over.`,
    ),
  ];
}

/** One push's opens: the count, the devices it reached and the share, or why not. */
export function pushOpensText(result: PushResult): string {
  if (result.measure !== "yes" || result.pushOpens === null) {
    const reason = result.measure === "yes" ? "couldn't be read" : REASONS[result.measure];
    return `Push opens not measured: ${reason}.`;
  }
  if (result.sentCount === 0) {
    return result.pushOpens === 0
      ? "Reached no device."
      : `${pushOpens(result.pushOpens)} · reached no device`;
  }
  const parts = [
    `${pushOpens(result.pushOpens)}${result.open ? " so far" : ""}`,
    `${devices(result.sentCount)} reached`,
  ];
  // More opens than devices means some tapped twice: a share would mislead.
  if (result.pushOpens <= result.sentCount) {
    parts.push(`${Math.round((result.pushOpens / result.sentCount) * 100)}%`);
  }
  return parts.join(" · ");
}

/** One push's listens: those started after it against those before. */
export function listensText(result: PushResult): string {
  const span = hoursOf(result.hours);
  return `${listens(result.listensAfter)} started in the ${span} after${
    result.open ? ", so far" : ""
  } · ${result.listensBefore} in the ${span} before`;
}

export const PUSH_HOW_TO_READ = `A push open is one tap on a push that loaded the site, not a person: the same device tapping twice counts twice. Each push is given the ${PUSH_WINDOW_HOURS} hours after it, or the time up to the next push when that comes sooner, because a tap cannot be told apart between two pushes. Opens are stored by the hour, so those hours are whole ones and start with the hour the push was sent in. Listens are not tied to a push: the page only compares how many started after it with how many started in the same length of time before, which shows a change in time and is not proof the push caused it. A push sent before links were tagged, or with a link that does not carry the push tag, says why its opens are not measured.`;
