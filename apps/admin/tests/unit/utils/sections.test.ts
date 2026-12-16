import { describe, expect, it } from "vitest";
import { activeSection, sectionsFor } from "~/utils/sections";

describe("sectionsFor", () => {
  it("gives an admin the seven sections in the shell's order", () => {
    expect(sectionsFor("admin").map((s) => [s.label, s.to])).toEqual([
      ["Overview", "/dashboard"],
      ["Music", "/sets"],
      ["Nights", "/tickets"],
      ["People", "/people"],
      ["Push", "/notifications"],
      ["Links", "/links"],
      ["Door", "/door"],
    ]);
  });

  it("sets the door apart from the other sections", () => {
    const door = sectionsFor("admin").filter((s) => s.group === "door");
    expect(door.map((s) => s.to)).toEqual(["/door"]);
  });

  it("puts people, push and links behind More on a phone", () => {
    const more = sectionsFor("admin").filter((s) => s.phone === "more");
    expect(more.map((s) => s.label)).toEqual(["People", "Push", "Links"]);
  });

  it("gives a door-only person the door alone", () => {
    expect(sectionsFor("door").map((s) => s.to)).toEqual(["/door"]);
  });
});

describe("activeSection", () => {
  it("finds the section a path belongs to", () => {
    expect(activeSection("/links")?.label).toBe("Links");
    expect(activeSection("/door")?.label).toBe("Door");
  });

  it("finds none for a path outside every section", () => {
    expect(activeSection("/")).toBeUndefined();
  });
});
