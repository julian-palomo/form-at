import { describe, expect, it } from "vitest";
import { correctedTime, parseMessage, parseRequest, utcDay } from "~/intake";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 24, 12);

const report = {
  kind: "listen",
  id: "3f2a9c1e-0000-4000-8000-000000000001",
  happenedAt: 1000,
  lastListenedAt: 61_000,
  setId: "set-a",
  setTitle: "Form:at 004",
  setArtist: "hubey",
  listenedSeconds: 60,
  endPosition: 75,
  isSaved: false,
  seq: 2,
};

describe("correctedTime", () => {
  it("dates what a phone two days behind heard a minute ago, a minute ago", () => {
    const phoneNow = NOW - 2 * DAY_MS;
    expect(correctedTime({ happenedAt: phoneNow - 60_000, sentAt: phoneNow, now: NOW })).toBe(
      NOW - 60_000,
    );
  });

  it("dates what a phone two days ahead heard a minute ago, a minute ago", () => {
    const phoneNow = NOW + 2 * DAY_MS;
    expect(correctedTime({ happenedAt: phoneNow - 60_000, sentAt: phoneNow, now: NOW })).toBe(
      NOW - 60_000,
    );
  });

  it("keeps the age of something sent days after it happened", () => {
    expect(correctedTime({ happenedAt: 5000, sentAt: 5000 + 3 * DAY_MS, now: NOW })).toBe(
      NOW - 3 * DAY_MS,
    );
  });

  it("gives the arrival for a time in the future or over 30 days back", () => {
    expect(correctedTime({ happenedAt: 9000, sentAt: 5000, now: NOW })).toBe(NOW);
    expect(correctedTime({ happenedAt: 0, sentAt: 31 * DAY_MS, now: NOW })).toBe(NOW);
  });
});

describe("utcDay", () => {
  it("names the UTC day", () => {
    expect(utcDay(Date.UTC(2026, 11, 24, 23, 59))).toBe("2026-12-24");
  });
});

describe("parseRequest", () => {
  it("reads a request", () => {
    expect(
      parseRequest({ sentAt: 5, appVersion: "abc1234", failedTries: 2, messages: [1] }),
    ).toEqual({ sentAt: 5, appVersion: "abc1234", failedTries: 2, messages: [1] });
  });

  it("takes a missing version as null and missing tries as none", () => {
    expect(parseRequest({ sentAt: 5, messages: [] })).toEqual({
      sentAt: 5,
      appVersion: null,
      failedTries: 0,
      messages: [],
    });
  });

  it("caps the tries a request can report at 100", () => {
    expect(parseRequest({ sentAt: 5, failedTries: 5000, messages: [] })?.failedTries).toBe(100);
  });

  it("refuses what isn't a request, and one of over 50 messages", () => {
    expect(parseRequest(null)).toBeNull();
    expect(parseRequest([])).toBeNull();
    expect(parseRequest({ messages: [] })).toBeNull();
    expect(parseRequest({ sentAt: 5, messages: "x" })).toBeNull();
    expect(parseRequest({ sentAt: 5, messages: Array(51).fill(report) })).toBeNull();
    expect(parseRequest({ sentAt: 5, appVersion: "v".repeat(201), messages: [] })).toBeNull();
  });
});

describe("parseMessage", () => {
  it("reads a report of a listen, its seconds floored", () => {
    expect(parseMessage({ ...report, listenedSeconds: 60.9, endPosition: 75.5 })).toEqual({
      ok: true,
      message: report,
    });
  });

  it("reads an action and an arrival, their content left for the app's own rules", () => {
    expect(parseMessage({ kind: "action", id: "a-1", happenedAt: 5, action: { x: 1 } })).toEqual({
      ok: true,
      message: { kind: "action", id: "a-1", happenedAt: 5, action: { x: 1 } },
    });
    expect(parseMessage({ kind: "arrival", id: "b-1", happenedAt: 5, arrival: null })).toEqual({
      ok: true,
      message: { kind: "arrival", id: "b-1", happenedAt: 5, arrival: null },
    });
  });

  it("names the id and the kind of a malformed message when it has them", () => {
    expect(parseMessage({ ...report, listenedSeconds: "60" })).toEqual({
      ok: false,
      id: report.id,
      kind: "listen",
      reason: "malformed",
    });
    expect(parseMessage({ kind: "listen" })).toEqual({
      ok: false,
      id: null,
      kind: "listen",
      reason: "malformed",
    });
    expect(parseMessage("x")).toEqual({
      ok: false,
      id: null,
      kind: "request",
      reason: "malformed",
    });
    expect(parseMessage({ kind: "other", id: "a-1" })).toEqual({
      ok: false,
      id: "a-1",
      kind: "request",
      reason: "malformed",
    });
  });

  it.each([
    ["a negative total", { listenedSeconds: -1 }],
    ["a seq that isn't whole", { seq: 1.5 }],
    ["an empty title", { setTitle: "" }],
    ["a position that isn't a number", { endPosition: "75" }],
    ["a time that isn't finite", { happenedAt: Number.NaN }],
    ["isSaved that isn't a boolean", { isSaved: 1 }],
  ])("refuses %s as malformed", (_name, change) => {
    expect(parseMessage({ ...report, ...change })).toMatchObject({
      ok: false,
      reason: "malformed",
    });
  });

  it.each([
    ["a title over 200 characters", { setTitle: "t".repeat(201) }],
    ["a set id over 200 characters", { setId: "s".repeat(201) }],
    ["a listen of over 24 hours", { listenedSeconds: 86_401 }],
    ["a seq over a million", { seq: 1_000_001 }],
  ])("refuses %s as too long, never trimmed", (_name, change) => {
    expect(parseMessage({ ...report, ...change })).toEqual({
      ok: false,
      id: report.id,
      kind: "listen",
      reason: "too_long",
    });
  });

  it("takes no id that isn't up to 64 letters, digits and hyphens", () => {
    expect(parseMessage({ ...report, id: "a b" })).toMatchObject({ ok: false, id: null });
    expect(parseMessage({ ...report, id: "a".repeat(65) })).toMatchObject({ ok: false, id: null });
  });

  it("takes a missing position as null", () => {
    const { endPosition: _, ...noPosition } = report;
    expect(parseMessage(noPosition)).toEqual({
      ok: true,
      message: { ...report, endPosition: null },
    });
  });
});
