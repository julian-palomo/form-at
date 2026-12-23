// The Overview's words. Each block of the page answers its question with one
// sentence computed from the numbers; the functions here return it as parts,
// so the page only renders them and the tests read them as text. Every
// sentence has a form for "nothing recorded" and one for "couldn't be read",
// and the second never contains a figure.
import type { LabelledCount, LastNight } from "~/data/overview";
import type { Period, WeekValue } from "~/utils/period";

export type Part = { text: string; strong?: boolean };

export type Change =
  | { kind: "percent"; percent: number }
  | { kind: "count"; count: number }
  | { kind: "none" };

export const plain = (text: string): Part => ({ text });
export const strong = (text: string): Part => ({ text, strong: true });
export const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** The change as a rounded percentage; none when either value is unread or the earlier is 0. */
export function percentChange(last: number | null, before: number | null): Change {
  if (last === null || before === null || before === 0) return { kind: "none" };
  return { kind: "percent", percent: Math.round((last / before - 1) * 100) };
}

/** The change as a signed count; none when either value is unread. */
export function countChange(last: number | null, before: number | null): Change {
  if (last === null || before === null) return { kind: "none" };
  return { kind: "count", count: last - before };
}

/** "31 hours", "7.8 hours", "1 hour": one decimal under ten hours. */
export function fmtHours(seconds: number): string {
  const hours = seconds / 3600;
  const shown = hours >= 10 ? String(Math.round(hours)) : String(Math.round(hours * 10) / 10);
  return `${shown} ${shown === "1" ? "hour" : "hours"}`;
}

/** ", 67% more than the 4 before." / ", the same as the 4 before."; a full stop when there is no percentage. */
export function comparison(change: Change): Part[] {
  if (change.kind !== "percent") return [plain(".")];
  if (change.percent === 0) return [plain(", "), strong("the same"), plain(" as the 4 before.")];
  const direction = change.percent > 0 ? "more" : "less";
  return [
    plain(", "),
    strong(`${Math.abs(change.percent)}% ${direction}`),
    plain(" than the 4 before."),
  ];
}

export function musicSentence(
  listening: {
    secondsLast: number;
    secondsBefore: number;
    /** The seconds of `listensLast`, the listens that count. */
    countedSecondsLast: number;
    listensLast: number;
  } | null,
): Part[] {
  if (!listening) return [plain("The listening numbers couldn't be read just now.")];
  const { secondsLast, secondsBefore, countedSecondsLast, listensLast } = listening;
  if (secondsLast === 0) return [plain("Nothing was listened to in the last 4 weeks.")];

  const parts = [strong(fmtHours(secondsLast)), plain(" listened in the last 4 weeks")];
  parts.push(...comparison(percentChange(secondsLast, secondsBefore)));
  if (secondsBefore === 0) parts.push(plain(" Nothing was listened to in the 4 before."));
  if (listensLast > 0) {
    const minutes = Math.round(countedSecondsLast / 60 / listensLast);
    parts.push(
      plain(" A listen lasts "),
      strong(`${minutes} ${plural(minutes, "minute", "minutes")}`),
      plain(" on average."),
    );
  }
  return parts;
}

export function visitsSentence(
  visits: {
    /** Visits read in the last four weeks; null when none of its days was read. */
    last: number | null;
    /** Visits in the four before; null unless every day of both halves was read. */
    before: number | null;
    /** Days of the period the archive did not cover. */
    missingDays: number;
    /** What the busiest week is called, when there is one. */
    busiest: string | null;
  } | null,
): Part[] {
  if (!visits || visits.last === null) return [plain("The visits couldn't be read just now.")];
  const { last, before, missingDays, busiest } = visits;
  const count = strong(`${last} ${plural(last, "visit", "visits")}`);

  if (missingDays > 0) {
    return [
      count,
      plain(" counted in the last 4 weeks. "),
      strong(`${missingDays} ${plural(missingDays, "day", "days")}`),
      plain(" of the period could not be read, so there is no comparison with the 4 before."),
    ];
  }
  if (last === 0) return [plain("No visits in the last 4 weeks.")];

  const parts = [count, plain(" in the last 4 weeks"), ...comparison(percentChange(last, before))];
  if (busiest) parts.push(plain(` The busiest week was the week of ${busiest}.`));
  return parts;
}

export function likesSentence(likes: {
  homeTaps: LabelledCount[] | null;
  mostSavedSet: string | null;
}): Part[] {
  if (!likes.homeTaps) return [plain("The taps couldn't be read just now.")];
  const top = [...likes.homeTaps].sort((a, b) => b.count - a.count)[0];
  const parts =
    top && top.count > 0
      ? [plain("On the home page, people tap "), strong(top.label), plain(" most.")]
      : [plain("Nobody tapped a button on the home page in the last 4 weeks.")];
  if (likes.mostSavedSet) {
    parts.push(plain(" The set saved most is "), strong(likes.mostSavedSet), plain("."));
  } else {
    parts.push(plain(" No set was saved."));
  }
  return parts;
}

export function nightSentence(
  night: (Pick<LastNight, "paid" | "checkedIn" | "door"> & { title: string }) | null,
): Part[] {
  if (!night) return [plain("The last night's numbers couldn't be read just now.")];
  const { title, paid, checkedIn, door } = night;
  const atDoor = door ? door.cash + door.card : 0;
  if (paid === 0 && atDoor === 0) {
    return [plain(`No tickets or door sales are recorded for ${title}.`)];
  }

  const people = (count: number) => `${count} ${plural(count, "person", "people")}`;
  const parts: Part[] = door
    ? [
        strong(people(checkedIn + atDoor)),
        plain(` came in at ${title}: `),
        strong(String(checkedIn)),
        plain(" with a ticket bought online and "),
        strong(String(atDoor)),
        plain(" who paid at the door."),
      ]
    : [strong(people(checkedIn)), plain(` came in at ${title} with a ticket bought online.`)];

  const unscanned = paid - checkedIn;
  if (unscanned > 0) {
    parts.push(
      plain(" "),
      strong(String(unscanned)),
      plain(` ${plural(unscanned, "ticket was", "tickets were")} never scanned.`),
    );
  }
  if (!door) parts.push(plain(" The door numbers are unavailable."));
  return parts;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "30 Nov" for an ISO day. */
export function fmtDay(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/**
 * What the busiest of the last four weeks is called: the night that falls in
 * it, or its Monday. Only complete weeks compete, since a week with a day
 * missing can't be called the busiest or ruled out; null when none has a visit.
 */
export function busiestWeek(
  weeks: WeekValue[],
  period: Pick<Period, "days">,
  nights: readonly { date: string; title: string }[],
): string | null {
  let best: { index: number; value: number } | null = null;
  for (let index = weeks.length / 2; index < weeks.length; index += 1) {
    const week = weeks[index];
    if (!week || week.daysRead < 7 || week.value === null || week.value === 0) continue;
    if (!best || week.value > best.value) best = { index, value: week.value };
  }
  if (!best) return null;
  const days = period.days.slice(best.index * 7, best.index * 7 + 7);
  const monday = days[0];
  if (!monday) return null;
  return nights.find((night) => days.includes(night.date))?.title ?? fmtDay(monday);
}

// The "How to read it" note of each block: what one bar is, what is counted
// and what is not, in words anyone on the team can follow.
export const HOW_TO_READ = {
  growing:
    "Each box compares the last 4 weeks with the 4 before. An arrow up means it grew, an arrow down that it fell. Opens of the installed app and devices that get our push are the closest we have to a loyal audience. The earlier push figure only counts devices still subscribed today, so it can be a little low.",
  music:
    "Each bar is the time people spent listening, all sets together. Gold bars are the last 4 weeks and the darker ones the 4 before: if the gold side is taller, more music is being listened to. A dotted line marks a night, a push or a new set, so you can see what it moved.",
  listensCountedBetter:
    "Listens are counted more completely since 16 Dec, so part of a rise across that day is the counting, not the listening.",
  visits:
    "A visit is one time someone comes to the site from outside, with robots left out. The site does not identify anyone, so the same person coming back twice counts as two visits: this is how busy the site is, not how many different people came. A striped bar is a week or day we could not fully read; it is never counted as zero.",
  sources:
    "The list of where they come from counts arrivals: each time someone lands on the site from outside or opens a tagged link. Direct is a typed address, a bookmark or a printed QR code without a tag, which cannot be told apart. Robots are not filtered there, so those numbers are a guide and will not add up to the visits.",
  likes:
    "Each number is how many times that button was tapped in the last 4 weeks. The longest bar is what people reach for first. Saving a set is the strongest sign of liking it: it takes 100 to 220MB on their phone.",
  night:
    "People who came in are the tickets scanned at the door plus the people who paid at the door. A ticket never scanned is someone who paid online and did not come.",
} as const;
