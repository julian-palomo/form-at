// The Music page's words: one sentence per question, returned as parts like
// the Overview's. Every sentence has a form for "nothing listened" and one
// for "couldn't be read", and the second never contains a figure.
import {
  type CountryShare,
  type SavedShare,
  type SetRow,
  TAP_PLACES,
  type TapPlace,
  type TapPlaceCounts,
  type TapPlaces,
} from "~/data/music";
import type { ListeningTimes } from "~/utils/listeningTimes";
import { type Part, fmtHours, plain, plural, strong } from "~/utils/overviewSentences";

export function howMuchSentence(
  listening: { seconds: number; listens: number; savedShare: SavedShare | null } | null,
): Part[] {
  if (!listening) return [plain("The listening numbers couldn't be read just now.")];
  const { seconds, listens, savedShare } = listening;
  if (seconds === 0) return [plain("Nothing was listened to in the last 4 weeks.")];

  const parts = [
    strong(fmtHours(seconds)),
    plain(" in the last 4 weeks, over "),
    strong(`${listens} ${plural(listens, "listen", "listens")}`),
    plain("."),
  ];
  if (!savedShare) {
    parts.push(plain(" How many played from a saved set couldn't be read."));
    return parts;
  }
  // Listens that don't say either way are left out of the share.
  const known = savedShare.fromSaved + savedShare.notFromSaved;
  if (known > 0) {
    parts.push(
      plain(" "),
      strong(`${Math.round((savedShare.fromSaved / known) * 100)}%`),
      plain(" of them played from a saved set, with no need for signal."),
    );
  }
  return parts;
}

export function setsSentence(rows: SetRow[] | null): Part[] {
  if (!rows) return [plain("The sets couldn't be read just now.")];
  const listened = rows.filter((row) => row.seconds > 0);
  const most = [...listened].sort((a, b) => b.seconds - a.seconds)[0];
  if (!most) return [plain("No set was listened to in the last 4 weeks.")];

  const furthest = listened
    .filter((row) => row.reach !== null)
    .sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0))[0];
  if (!furthest) return [strong(most.name), plain(" has the most hours.")];
  if (furthest.setId === most.setId) {
    return [
      strong(most.name),
      plain(" has the most hours, and is also the one heard closest to the end."),
    ];
  }
  return [
    strong(most.name),
    plain(" has the most hours. "),
    strong(furthest.name),
    plain(" is the one heard closest to the end."),
  ];
}

const NOT_A_COUNTRY = new Set(["Elsewhere", "Unknown", "Tor network"]);

export function countriesSentence(countries: CountryShare[] | null): Part[] {
  if (!countries) return [plain("The countries couldn't be read just now.")];
  if (countries.length === 0) return [plain("Nothing was listened to in the last 4 weeks.")];
  const [first, second] = countries.filter((country) => !NOT_A_COUNTRY.has(country.label));
  if (!first) return [plain("Where the listening comes from isn't known.")];
  if (!second) {
    // With listening that has no country beside it, "all" would claim too much.
    const lead =
      countries.length > 1 ? "The listening we can place is from " : "All the listening is from ";
    return [plain(lead), strong(first.label), plain(".")];
  }
  return [
    plain("Most listening is from "),
    strong(first.label),
    plain(", then "),
    strong(second.label),
    plain("."),
  ];
}

/** Under this many listens in the period, no day or hour is named. */
const LISTENING_TIMES_MIN_LISTENS = 20;

export const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** "midnight", "1am" … "11am", "noon", "1pm" … "11pm". */
function hourName(hour: number): string {
  if (hour === 0) return "midnight";
  if (hour === 12) return "noon";
  return hour < 12 ? `${hour}am` : `${hour - 12}pm`;
}

// The positions holding the largest count.
function tops(counts: number[]): number[] {
  const most = Math.max(...counts);
  return counts.flatMap((count, index) => (count === most ? [index] : []));
}

// One name, two joined by "and", or the fallback when more than two tie.
function named(positions: number[], name: (position: number) => string, lead: string): Part[] {
  if (positions.length > 2) return [];
  return [plain(lead), strong(positions.map(name).join(" and "))];
}

export function whenSentence(times: ListeningTimes | null): Part[] {
  if (!times) return [plain("When people listen couldn't be read just now.")];
  if (times.listens === 0) return [plain("No listens started in these eight weeks.")];
  if (times.listens < LISTENING_TIMES_MIN_LISTENS) {
    return [
      plain("Too few listens in these eight weeks to say when people listen: "),
      strong(String(times.listens)),
      plain(" so far."),
    ];
  }
  const days = named(tops(times.byWeekday), (day) => WEEKDAY_NAMES[day] ?? "", "most often on ");
  const hours = named(tops(times.byHour), hourName, "around ");
  return [
    plain("Listens start "),
    ...(days.length > 0 ? days : [plain("on no day in particular")]),
    plain(", and "),
    ...(hours.length > 0 ? hours : [plain("at no hour in particular")]),
    plain("."),
  ];
}

/** A tap place as a list's label. */
export const TAP_PLACE_LABELS: Record<TapPlace, string> = {
  card: "Set card",
  "set-page": "Set page",
  player: "Player",
};

// A tap place inside a sentence.
const TAP_PLACE_IN_WORDS: Record<TapPlace, string> = {
  card: "the set card in a list",
  "set-page": "the set page",
  player: "the full player",
};

/** The taps of a kind, all places together. */
export const tapsTotal = (counts: TapPlaceCounts) =>
  TAP_PLACES.reduce((total, place) => total + counts[place], 0);

// With fewer taps of a kind than this, one person's taps decide the place, so
// the sentence gives the count and names none.
const TAP_PLACES_MIN_TAPS = 10;

// One kind of tap: the place most of them come from, both places of a tie,
// or no place when the three tie or the taps are under the minimum.
function tapKindParts(counts: TapPlaceCounts, one: string, many: string): Part[] {
  const total = tapsTotal(counts);
  if (total === 0) return [plain(`No ${one} has been counted with its place yet.`)];
  if (total < TAP_PLACES_MIN_TAPS) {
    return [plain(`Too few ${many} to say from where: ${total} so far.`)];
  }
  const most = Math.max(...TAP_PLACES.map((place) => counts[place]));
  const top = TAP_PLACES.filter((place) => counts[place] === most);
  const Many = many.charAt(0).toUpperCase() + many.slice(1);
  if (top.length === TAP_PLACES.length) {
    return [
      plain(`${Many} come evenly from the three places: `),
      strong(`${most} each`),
      plain(` of ${total}.`),
    ];
  }
  if (top.length === 2) {
    return [
      plain(`${Many} come as often from `),
      strong(top.map((place) => TAP_PLACE_IN_WORDS[place]).join(" and ")),
      plain(": "),
      strong(`${most} each`),
      plain(` of ${total}.`),
    ];
  }
  return [
    plain(`Most ${many} come from `),
    strong(top.map((place) => TAP_PLACE_IN_WORDS[place]).join("")),
    plain(": "),
    strong(`${most} of ${total}`),
    plain("."),
  ];
}

export function tapPlacesSentence(tapPlaces: TapPlaces | null): Part[] {
  if (!tapPlaces) return [plain("The places of shares and saves couldn't be read just now.")];
  if (tapsTotal(tapPlaces.shares) + tapsTotal(tapPlaces.saves) === 0) {
    return [plain("No share or save has been counted with its place yet.")];
  }
  return [
    ...tapKindParts(tapPlaces.shares, "share", "shares"),
    plain(" "),
    ...tapKindParts(tapPlaces.saves, "save", "saves"),
  ];
}

export const MUSIC_HOW_TO_READ = {
  howMuch:
    "Each bar is the time people spent listening, all sets together. A listen is one go at a set, from pressing play until it stops or they move to another set, and it counts once it reaches 20 seconds; the time of shorter ones is still in the bars. Played from a saved set means the set was kept on the phone, so it plays with no signal. A few listens don't say whether they were, and are left out of that percentage.",
  sets: "Hours is the total time listened. The small bar shows how far into the set an average listen gets: a long set with a short bar means people start it and leave early. Saved is how many times it was kept on a phone to play with no signal.",
  countries:
    "The country is the one the connection comes from, so someone on holiday counts where they are. Unknown means the connection did not say.",
  leaving:
    "The first bar is everyone who listened for 20 seconds or more; each bar after it is who was still listening a tenth of the set later. Where the bars drop steeply, many people left at that point of the set; bars that stay tall mean people stay to the end. A set gets its chart once 20 listens are counted, because with fewer one person moves it too much.",
  when: "A listen of 20 seconds or more is counted at the moment it starts, on the day and in the hour it was in Glasgow, even when the listener is abroad. The bars add up the same eight weeks as the rest of the page, so each day of the week is in them eight times. Around 9pm means the hour from 9:00 to 9:59. With few listens a quiet day or hour may just be chance, not a pattern.",
  tapPlaces:
    "A share or a save can be tapped in three places: a set's card in a list, the set's own page, or the full-screen player. Each tap is stored with its place since 16 Dec; taps from before have none and are left out. These are taps, not people: one person sharing twice counts twice. The sentence names a place for shares, and for saves, only from 10 taps of that kind, because with fewer one person moves it too much; the bars show every tap either way. Unlike the blocks above, this one also counts this week so far.",
  countedBetter:
    "Listens are counted more completely since 16 Dec, so numbers before that day are a little low.",
} as const;
