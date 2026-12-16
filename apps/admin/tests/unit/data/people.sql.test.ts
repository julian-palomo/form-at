// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { readInstallSteps, readPeople, readPushAsks } from "~/data/people";
import { overviewPeriod } from "~/utils/period";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The two counts of the People page against real SQLite built from
// apps/web/schema.sql: which event lands in which field, and the window.

const NOW = new Date("2026-12-16T12:00:00Z");
const period = overviewPeriod(NOW);
const IN_PERIOD = period.midMs + 3_600_000;

let db: TestD1;

function event(type: string, at = IN_PERIOD, times = 1) {
  for (let i = 0; i < times; i += 1) {
    db.raw
      .prepare("INSERT INTO events (event_type, is_standalone, created_at) VALUES (?, 0, ?)")
      .run(type, at);
  }
}

beforeEach(() => {
  db = createTestD1();
});

describe("readInstallSteps on SQLite", () => {
  it("adds the three ways installing is offered, and keeps not-nows and installs apart", async () => {
    event("install_prompt_shown", IN_PERIOD, 3);
    event("install_cta_instructions_shown", IN_PERIOD, 2);
    event("story_install_gate_shown", IN_PERIOD, 1);
    event("install_dismissed", IN_PERIOD, 4);
    event("install_accepted", IN_PERIOD, 5);
    expect(await readInstallSteps(db, period)).toEqual({ offered: 6, notNow: 4, installed: 5 });
  });

  it("counts the last four weeks only: from their first instant, up to the period's end", async () => {
    event("install_accepted", period.midMs);
    event("install_accepted", period.midMs - 1);
    event("install_accepted", period.endMs - 1);
    event("install_accepted", period.endMs);
    expect((await readInstallSteps(db, period)).installed).toBe(2);
  });

  it("answers zeros when nothing is stored", async () => {
    expect(await readInstallSteps(db, period)).toEqual({ offered: 0, notNow: 0, installed: 0 });
  });

  it("leaves other events out", async () => {
    event("app_launch", IN_PERIOD, 7);
    event("notify_prompt_shown", IN_PERIOD, 2);
    expect(await readInstallSteps(db, period)).toEqual({ offered: 0, notNow: 0, installed: 0 });
  });
});

describe("readPushAsks on SQLite", () => {
  it("puts each answer in its field", async () => {
    event("notify_prompt_shown", IN_PERIOD, 9);
    event("notify_accepted", IN_PERIOD, 5);
    event("notify_declined", IN_PERIOD, 3);
    expect(await readPushAsks(db, period)).toEqual({ asked: 9, yes: 5, notNow: 3 });
  });

  it("does not count the earlier install nudge as an ask", async () => {
    event("notify_install_nudge_shown", IN_PERIOD, 4);
    expect(await readPushAsks(db, period)).toEqual({ asked: 0, yes: 0, notNow: 0 });
  });

  it("counts the last four weeks only", async () => {
    event("notify_prompt_shown", period.midMs - 1);
    event("notify_prompt_shown", period.midMs);
    event("notify_prompt_shown", period.endMs);
    expect((await readPushAsks(db, period)).asked).toBe(1);
  });
});

describe("readPeople on SQLite", () => {
  it("reads every block of an empty database as nothing recorded, and the visits as not read", async () => {
    const people = await readPeople(db, NOW);
    expect(people.installSteps).toEqual({ offered: 0, notNow: 0, installed: 0 });
    expect(people.pushAsks).toEqual({ asked: 0, yes: 0, notNow: 0 });
    expect(people.pushDevices).toEqual({ today: 0, earlier: 0 });
    expect(people.appOpens).toHaveLength(56);
    expect(people.visits).toEqual({ visits: null, daysRead: 0 });
    expect(people.isSampleData).toBe(false);
  });

  it("gives null, never zero, for the blocks whose table can't be read, and keeps the rest", async () => {
    db.raw.exec("DROP TABLE events");
    const people = await readPeople(db, NOW);
    expect(people.installSteps).toBeNull();
    expect(people.pushAsks).toBeNull();
    expect(people.appOpens).toBeNull();
    expect(people.pushDevices).toEqual({ today: 0, earlier: 0 });
  });
});
