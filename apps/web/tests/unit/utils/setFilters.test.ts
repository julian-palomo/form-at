import type { MusicSet } from "@form-at/data/sets";
import { describe, expect, it } from "vitest";
import {
  type SetFilter,
  filterChoices,
  filterSets,
  groupByNight,
  isFilterActive,
  oneLineDjName,
} from "~/utils/setFilters";

function set(id: string, artist: string, djId: string, eventId: string, title: string): MusicSet {
  return {
    id,
    artist,
    djId,
    eventId,
    title,
    date: "2026-01-01",
    src: `https://example.invalid/${id}.mp3`,
  };
}

const hubey003 = set("a", "hubey", "hubey", "format-003", "Form:at 003");
const unreal003 = set("b", "Unreal", "unreal", "format-003", "Form:at 003");
const hubey002 = set("c", "hubey", "hubey", "format-002", "Form:at 002");
const brandon002 = set("d", "Brandon Lee Vear", "brandon-lee-vear", "format-002", "Form:at 002");
const til001 = set("e", "t.i.l.", "til", "format-001", "Form:at 001");
const all = [hubey002, hubey003, unreal003, brandon002, til001];

const none: SetFilter = { text: "", djId: null, eventId: null, savedIds: null };
const ids = (sets: MusicSet[]) => sets.map((s) => s.id);

describe("filterSets", () => {
  it("returns every set when nothing is active", () => {
    expect(filterSets(all, none)).toEqual(all);
    expect(isFilterActive(none)).toBe(false);
  });

  it("keeps the sets whose DJ name holds the text, whatever its case", () => {
    expect(ids(filterSets(all, { ...none, text: "BRANDON" }))).toEqual(["d"]);
  });

  it("keeps the sets whose night name holds the text", () => {
    expect(ids(filterSets(all, { ...none, text: "at 003" }))).toEqual(["a", "b"]);
  });

  it("ignores spaces around the text, and text of spaces alone is not a filter", () => {
    expect(ids(filterSets(all, { ...none, text: "  unreal " }))).toEqual(["b"]);
    expect(filterSets(all, { ...none, text: "   " })).toEqual(all);
    expect(isFilterActive({ ...none, text: "   " })).toBe(false);
  });

  it("keeps one DJ's sets", () => {
    expect(ids(filterSets(all, { ...none, djId: "hubey" }))).toEqual(["c", "a"]);
  });

  it("keeps one night's sets", () => {
    expect(ids(filterSets(all, { ...none, eventId: "format-002" }))).toEqual(["c", "d"]);
  });

  it("keeps the saved sets", () => {
    expect(ids(filterSets(all, { ...none, savedIds: new Set(["b", "e"]) }))).toEqual(["b", "e"]);
    expect(isFilterActive({ ...none, savedIds: new Set() })).toBe(true);
  });

  it("asks a set to match text, DJ, night and saved all at once", () => {
    const filter: SetFilter = {
      text: "hub",
      djId: "hubey",
      eventId: "format-003",
      savedIds: new Set(["a", "c"]),
    };
    expect(ids(filterSets(all, filter))).toEqual(["a"]);
  });

  it("returns nothing when no set matches", () => {
    expect(filterSets(all, { ...none, text: "zzz" })).toEqual([]);
    expect(filterSets(all, { ...none, djId: "unreal", eventId: "format-002" })).toEqual([]);
  });
});

describe("groupByNight", () => {
  it("groups the sets by night, newest night first, keeping the sets' order", () => {
    const nights = groupByNight(all);
    expect(nights.map((night) => night.title)).toEqual([
      "Form:at 003",
      "Form:at 002",
      "Form:at 001",
    ]);
    expect(ids(nights[0]?.sets ?? [])).toEqual(["a", "b"]);
    expect(nights[0]?.date).toBe("2026-08-28");
  });

  it("groups a set with no night under its own title and date", () => {
    const loose: MusicSet = {
      id: "x",
      artist: "hubey",
      title: "Home session",
      date: "2026-11-01",
      src: "https://example.invalid/x.mp3",
    };
    const nights = groupByNight([til001, loose]);
    expect(nights.map((night) => night.title)).toEqual(["Home session", "Form:at 001"]);
    expect(nights[0]?.date).toBe("2026-11-01");
  });
});

describe("filterChoices", () => {
  it("lists only the DJs and nights that have a set, residents apart from guests", () => {
    const choices = filterChoices(all);
    expect(choices.residents.map((dj) => dj.id)).toEqual(["hubey", "til"]);
    expect(choices.guests.map((dj) => dj.id)).toEqual(["unreal", "brandon-lee-vear"]);
    expect(choices.nights.map((night) => night.id)).toEqual([
      "format-003",
      "format-002",
      "format-001",
    ]);
  });
});

describe("oneLineDjName", () => {
  it("keeps a name of at most 11 characters whole, in lowercase", () => {
    expect(oneLineDjName("hubey")).toBe("hubey");
    expect(oneLineDjName("Julz Lever")).toBe("julz lever");
    expect(oneLineDjName("Iona Violet")).toBe("iona violet");
  });

  it("keeps only the first word of a longer name", () => {
    expect(oneLineDjName("Brandon Lee Vear")).toBe("brandon");
    expect(oneLineDjName("Ángel Negrín")).toBe("ángel");
  });
});
