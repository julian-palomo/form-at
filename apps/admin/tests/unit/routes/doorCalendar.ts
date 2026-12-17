import type { Event } from "@form-at/data/events";
import { getEvent } from "@form-at/data/events";

const night004 = getEvent("format-004");
if (!night004) throw new Error("format-004 is missing from the calendar");

/**
 * The calendar the door endpoints' tests pass: 004 alone, so at their clock
 * (Jan 2027) the door night is 004 however the real calendar grows.
 */
export const DOOR_CALENDAR: Event[] = [night004];

/** A night still to come at the tests' clock, with no capacity. */
export const NIGHT_TO_COME: Event = {
  ...night004,
  id: "format-next",
  title: "Form:at next",
  shortName: "next",
  date: "2027-03-01",
  capacity: undefined,
};
