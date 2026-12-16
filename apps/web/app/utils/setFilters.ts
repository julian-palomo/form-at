import { type DJ, getDJ } from "@form-at/data/djs";
import { type Event, getEvent } from "@form-at/data/events";
import type { MusicSet } from "@form-at/data/sets";

// What the sets page filters by. `savedIds` is null while the saved filter is
// off; a Set, even an empty one, while it is on.
export type SetFilter = {
  text: string;
  djId: string | null;
  eventId: string | null;
  savedIds: ReadonlySet<string> | null;
};

export function isFilterActive(filter: SetFilter): boolean {
  return (
    filter.text.trim() !== "" ||
    filter.djId !== null ||
    filter.eventId !== null ||
    filter.savedIds !== null
  );
}

// A set stays when it matches every part of the filter that is on. The text
// is looked for in the DJ's name and the night's name.
export function filterSets(sets: MusicSet[], filter: SetFilter): MusicSet[] {
  const text = filter.text.trim().toLowerCase();
  return sets.filter((set) => {
    if (filter.djId !== null && set.djId !== filter.djId) return false;
    if (filter.eventId !== null && set.eventId !== filter.eventId) return false;
    if (filter.savedIds !== null && !filter.savedIds.has(set.id)) return false;
    if (text === "") return true;
    return set.artist.toLowerCase().includes(text) || set.title.toLowerCase().includes(text);
  });
}

export type NightGroup = {
  /** The night's id, or the set's title when it belongs to no night. */
  key: string;
  title: string;
  /** ISO date. */
  date: string;
  sets: MusicSet[];
};

// The sets under their night, newest night first. Inside a night the sets
// keep the order they came in. A set with no night groups with the sets that
// share its title.
export function groupByNight(sets: MusicSet[]): NightGroup[] {
  const groups = new Map<string, NightGroup>();
  for (const set of sets) {
    const event = set.eventId ? getEvent(set.eventId) : undefined;
    const key = event?.id ?? set.title;
    const group = groups.get(key);
    if (group) {
      group.sets.push(set);
    } else {
      groups.set(key, {
        key,
        title: event?.title ?? set.title,
        date: event?.date ?? set.date,
        sets: [set],
      });
    }
  }
  return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export type FilterChoices = {
  residents: DJ[];
  guests: DJ[];
  nights: Event[];
};

// The DJs and nights a visitor can filter by: only those with a set, in the
// order their sets come in, nights newest first.
export function filterChoices(sets: MusicSet[]): FilterChoices {
  const djIds = new Set<string>();
  const eventIds = new Set<string>();
  for (const set of sets) {
    if (set.djId) djIds.add(set.djId);
    if (set.eventId) eventIds.add(set.eventId);
  }
  const djs = [...djIds].map(getDJ).filter((dj) => dj !== undefined);
  const nights = [...eventIds]
    .map(getEvent)
    .filter((event) => event !== undefined)
    .sort((a, b) => b.date.localeCompare(a.date));
  return {
    residents: djs.filter((dj) => dj.type === "resident"),
    guests: djs.filter((dj) => dj.type === "guest"),
    nights,
  };
}

// The longest name that fits on one line under a DJ's photo in the filter.
const MAX_ONE_LINE = 11;

// A DJ's name for one line under their photo: whole when it fits, its first
// word otherwise.
export function oneLineDjName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.length <= MAX_ONE_LINE) return lower;
  return lower.split(" ")[0] ?? lower;
}
