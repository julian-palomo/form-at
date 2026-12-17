import { describe, expect, it } from "vitest";
import { earlierNights, parseNightQuery, pickNight, toNightList } from "~/utils/nights";

const NOV = new Date("2026-11-14T21:30:00Z");
const DEC = new Date("2026-12-16T12:00:00Z");

describe("toNightList", () => {
  it("names each night by its short name and day, newest first", () => {
    const list = toNightList(["format-003", "format-004"], NOV);
    expect(list.map((night) => [night.id, night.label, night.title, night.isPast])).toEqual([
      ["format-004", "004 · 5 Dec", "Form:at 004", false],
      ["format-003", "003 · 28 Aug", "Form:at 003", true],
    ]);
  });

  it("counts a night as past from noon of the day after", () => {
    expect(toNightList(["format-004"], DEC)[0]?.isPast).toBe(true);
    expect(toNightList(["format-004"], new Date("2026-12-06T11:59:00Z"))[0]?.isPast).toBe(false);
  });

  it("keeps a night with no event, named by its id, last and past", () => {
    const list = toNightList(["mystery", "format-003"], NOV);
    expect(list.map((night) => night.id)).toEqual(["format-003", "mystery"]);
    expect(list[1]).toEqual({
      id: "mystery",
      label: "mystery",
      title: "mystery",
      date: null,
      isPast: true,
    });
  });
});

describe("pickNight", () => {
  const list = toNightList(["format-003", "format-004"], NOV);

  it("takes the night asked for", () => {
    expect(pickNight(list, "format-003")?.id).toBe("format-003");
  });

  it("falls back to the newest for an unknown night or none", () => {
    expect(pickNight(list, "format-999")?.id).toBe("format-004");
    expect(pickNight(list, undefined)?.id).toBe("format-004");
  });

  it("has no night to give from an empty list", () => {
    expect(pickNight([], "format-004")).toBeNull();
  });
});

describe("earlierNights", () => {
  const list = toNightList(["format-003", "format-004", "mystery"], NOV);
  const night = (id: string) => {
    const found = list.find((candidate) => candidate.id === id);
    if (!found) throw new Error(`no night ${id}`);
    return found;
  };

  it("gives the nights dated before the chosen one", () => {
    expect(earlierNights(list, night("format-004")).map((n) => n.id)).toEqual(["format-003"]);
    expect(earlierNights(list, night("format-003"))).toEqual([]);
  });

  it("never counts a night with no date as earlier, nor gives it earlier nights", () => {
    expect(earlierNights(list, night("mystery"))).toEqual([]);
  });
});

describe("parseNightQuery", () => {
  it("keeps an event id", () => {
    expect(parseNightQuery({ night: "format-004" })).toEqual({ night: "format-004" });
  });

  it("drops anything that can't be one", () => {
    for (const raw of [
      null,
      "format-004",
      {},
      { night: 4 },
      { night: "" },
      { night: "a".repeat(65) },
      { night: "format 004" },
      { night: "Format-004" },
      { night: "x'; DROP TABLE tickets" },
    ]) {
      expect(parseNightQuery(raw)).toEqual({});
    }
  });
});
