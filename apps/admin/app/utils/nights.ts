// Which night the Nights page shows. The nights it can show are the ones
// that have tiers in D1; their names and dates come from the event calendar.
import { getEvent, hasEnded } from "@form-at/data/events";
import { fmtDay } from "~/utils/overviewSentences";

export type Night = {
  id: string;
  /** "004 · 5 Dec" for the picker; the id for a night with no event. */
  label: string;
  /** "Form:at 004" for a sentence; the id for a night with no event. */
  title: string;
  /** The night's day, `YYYY-MM-DD`; null for a night with no event. */
  date: string | null;
  isPast: boolean;
};

/**
 * The nights for the given event ids, newest first. An id with no event in
 * the calendar still has tiers and orders, so it stays: named by its id,
 * last, and past.
 */
export function toNightList(eventIds: readonly string[], now: Date): Night[] {
  const nights = eventIds.map((id): Night => {
    const event = getEvent(id);
    if (!event) return { id, label: id, title: id, date: null, isPast: true };
    return {
      id,
      label: `${event.shortName} · ${fmtDay(event.date)}`,
      title: event.title,
      date: event.date,
      isPast: hasEnded(event, now),
    };
  });
  return nights.sort((a, b) => {
    if (a.date === null || b.date === null) {
      if (a.date === b.date) return a.id.localeCompare(b.id);
      return a.date === null ? 1 : -1;
    }
    return b.date.localeCompare(a.date);
  });
}

/** The night asked for when it is in the list, else the newest; null from an empty list. */
export function pickNight(list: readonly Night[], requested: string | undefined): Night | null {
  return list.find((night) => night.id === requested) ?? list[0] ?? null;
}

/** The nights dated before the given one. A night with no date is never earlier, and has none. */
export function earlierNights(list: readonly Night[], night: Night): Night[] {
  const { date } = night;
  if (date === null) return [];
  return list.filter((other) => other.date !== null && other.date < date);
}

const NIGHT_ID = /^[a-z0-9-]{1,64}$/;

/** Narrows the page's input to an event id; anything else asks for the default night. */
export function parseNightQuery(raw: unknown): { night?: string } {
  if (!raw || typeof raw !== "object") return {};
  const { night } = raw as Record<string, unknown>;
  return typeof night === "string" && NIGHT_ID.test(night) ? { night } : {};
}
