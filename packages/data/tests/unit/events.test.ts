import { describe, expect, it } from "vitest";
import {
  events,
  type Event,
  getNextEvent,
  getPastEvents,
  getUpcomingEvents,
  hasEnded,
} from "~/events";

function night(id: string, date: string): Event {
  return {
    id,
    title: id,
    shortName: id,
    date,
    venue: "Stereo, Glasgow",
    city: "Glasgow",
    lineupIds: [],
    audio: "techno",
    runtime: "23:00 — 04:00",
  };
}

const dec = night("dec", "2026-12-05");
const aug = night("aug", "2026-08-28");
const feb = night("feb", "2027-02-26");

describe("hasEnded", () => {
  it("is false until noon UTC on the day after the night", () => {
    expect(hasEnded(dec, new Date("2026-11-10T10:00:00Z"))).toBe(false);
    // Doors are open and it is already the next calendar day.
    expect(hasEnded(dec, new Date("2026-12-06T03:00:00Z"))).toBe(false);
    expect(hasEnded(dec, new Date("2026-12-06T11:59:59Z"))).toBe(false);
  });

  it("is true from noon UTC on the day after the night", () => {
    expect(hasEnded(dec, new Date("2026-12-06T12:00:00Z"))).toBe(true);
    expect(hasEnded(dec, new Date("2026-12-15T10:00:00Z"))).toBe(true);
  });
});

describe("getUpcomingEvents and getPastEvents", () => {
  it("move a night from upcoming to past once it has ended, with no edit to the data", () => {
    const before = new Date("2026-12-05T20:00:00Z");
    expect(getUpcomingEvents(before, [dec, aug])).toEqual([dec]);
    expect(getPastEvents(before, [dec, aug])).toEqual([aug]);

    const after = new Date("2026-12-15T10:00:00Z");
    expect(getUpcomingEvents(after, [dec, aug])).toEqual([]);
    expect(getPastEvents(after, [dec, aug])).toEqual([dec, aug]);
  });

  it("list upcoming soonest first and past most recent first, whatever their order", () => {
    const now = new Date("2026-11-10T10:00:00Z");
    expect(getUpcomingEvents(now, [feb, dec])).toEqual([dec, feb]);
    const later = new Date("2027-03-01T10:00:00Z");
    expect(getPastEvents(later, [aug, feb, dec])).toEqual([feb, dec, aug]);
  });
});

describe("getNextEvent", () => {
  it("is the night until it has ended, then nothing", () => {
    expect(getNextEvent(new Date("2026-12-06T11:59:59Z"), [dec])).toBe(dec);
    expect(getNextEvent(new Date("2026-12-06T12:00:00Z"), [dec])).toBeUndefined();
  });

  it("picks the soonest of several, whatever their order", () => {
    expect(getNextEvent(new Date("2026-11-10T10:00:00Z"), [feb, dec])).toBe(dec);
    expect(getNextEvent(new Date("2026-12-07T10:00:00Z"), [feb, dec])).toBe(feb);
  });
});

describe("shortName", () => {
  it("is set on every night and never shared by two", () => {
    const names = events.map((event) => event.shortName);
    expect(names.every((name) => typeof name === "string" && name.length > 0)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it("is the number for a numbered night and initials with the year otherwise", () => {
    const byId = Object.fromEntries(events.map((event) => [event.id, event.shortName]));
    expect(byId["format-003"]).toBe("003");
    expect(byId["seafield-sound"]).toBe("SS26");
  });
});

describe("onSaleDay", () => {
  it("is an ISO day before the night's own date wherever it is set", () => {
    const withDay = events.filter((event) => event.onSaleDay !== undefined);
    expect(withDay.length).toBeGreaterThan(0);
    for (const event of withDay) {
      expect(event.onSaleDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect((event.onSaleDay ?? "") < event.date).toBe(true);
    }
  });
});

describe("capacity", () => {
  it("is a whole number of people wherever it is set, and 004 holds 300", () => {
    for (const event of events.filter((e) => e.capacity !== undefined)) {
      expect(Number.isInteger(event.capacity)).toBe(true);
      expect(event.capacity ?? 0).toBeGreaterThan(0);
    }
    expect(events.find((e) => e.id === "format-004")?.capacity).toBe(300);
  });
});
