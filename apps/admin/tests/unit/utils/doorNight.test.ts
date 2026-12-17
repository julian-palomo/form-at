import type { Event } from "@form-at/data/events";
import { describe, expect, it } from "vitest";
import { latestEndedNight, pickDoorNight } from "~/utils/doorNight";

const night = (id: string, date: string): Event => ({
  id,
  title: id,
  shortName: id,
  date,
  venue: "Glasgow",
  city: "Glasgow",
  lineupIds: [],
  audio: "",
  runtime: "",
});

const n4 = night("n4", "2026-12-05");
const n5 = night("n5", "2027-02-26");
const n6 = night("n6", "2027-05-01");
const at = (iso: string) => new Date(iso);

describe("pickDoorNight", () => {
  it("is the next night while it is still to come", () => {
    expect(pickDoorNight(at("2027-01-10T12:00:00Z"), [n4, n5])?.id).toBe("n5");
  });

  it("stays on the night through the small hours until noon the day after", () => {
    expect(pickDoorNight(at("2027-02-27T03:00:00Z"), [n4, n5])?.id).toBe("n5");
    expect(pickDoorNight(at("2027-02-27T11:59:59Z"), [n4, n5])?.id).toBe("n5");
  });

  it("moves to the next night from noon the day after", () => {
    expect(pickDoorNight(at("2027-02-27T12:00:00Z"), [n4, n5, n6])?.id).toBe("n6");
  });

  it("is the soonest of two nights to come, whatever their order", () => {
    expect(pickDoorNight(at("2027-01-10T12:00:00Z"), [n6, n4, n5])?.id).toBe("n5");
  });

  it("is the latest night when every night has ended", () => {
    expect(pickDoorNight(at("2027-06-01T12:00:00Z"), [n5, n6, n4])?.id).toBe("n6");
  });

  it("is null with no night at all", () => {
    expect(pickDoorNight(at("2027-01-10T12:00:00Z"), [])).toBeNull();
  });
});

describe("latestEndedNight", () => {
  it("is the latest ended night while a later one is coming", () => {
    expect(latestEndedNight(at("2027-01-10T12:00:00Z"), [n5, n4])?.id).toBe("n4");
  });

  it("counts a night as ended only from noon the day after", () => {
    expect(latestEndedNight(at("2027-02-27T11:00:00Z"), [n4, n5])?.id).toBe("n4");
    expect(latestEndedNight(at("2027-02-27T12:00:00Z"), [n4, n5])?.id).toBe("n5");
  });

  it("is null while no night has ended", () => {
    expect(latestEndedNight(at("2026-01-01T12:00:00Z"), [n4, n5])).toBeNull();
  });
});
