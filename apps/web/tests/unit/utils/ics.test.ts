import type { Event } from "@form-at/data/events";
import { describe, expect, it } from "vitest";
import { buildIcs } from "~/utils/ics";

const event: Event = {
  id: "format-004",
  title: "Form:at 004",
  date: "2026-12-05",
  venue: "Stereo, Glasgow",
  city: "Glasgow",
  lineupIds: [],
  audio: "techno",
  runtime: "23:00 — 03:00",
};

describe("buildIcs", () => {
  it("links back to the event's page, tagged as coming from a calendar", () => {
    expect(buildIcs(event).split("\r\n")).toContain(
      "URL:https://formatglasgow.com/events/format-004?ref=calendar",
    );
  });
});
