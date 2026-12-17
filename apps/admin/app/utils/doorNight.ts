// Which night the door works on, and which night the Overview reports as the
// last one. Both come from the event calendar, so a new night needs only its
// entry in packages/data/src/events.ts.
import { events, type Event, getNextEvent, getPastEvents } from "@form-at/data/events";

/**
 * The door night: the soonest night that hasn't ended (a night lasts until
 * noon the day after its date), else the latest night. null with no night.
 */
export function pickDoorNight(now: Date, from: Event[] = events): Event | null {
  return getNextEvent(now, from) ?? getPastEvents(now, from)[0] ?? null;
}

/** The latest night that has ended; null while none has. */
export function latestEndedNight(now: Date, from: Event[] = events): Event | null {
  return getPastEvents(now, from)[0] ?? null;
}

/** The door endpoints' answer when the calendar has no night at all. */
export function noDoorNight(): Response {
  return Response.json({ error: "no_door_night" }, { status: 409 });
}
