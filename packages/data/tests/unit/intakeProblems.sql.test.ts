import { expect, it } from "vitest";
import {
  addToIntakeDay,
  countProblems,
  intakeProblemsSince,
  readIntakeDay,
  sumProblemsSince,
} from "~/intakeProblems";
import { createTestD1 } from "../helpers/sqliteD1";

it("adds up the problems of a day by kind and reason", async () => {
  const db = createTestD1();
  await countProblems(db, "2026-12-24", [
    { kind: "listen", reason: "malformed", count: 2 },
    { kind: "request", reason: "failed_tries", count: 3 },
  ]);
  await countProblems(db, "2026-12-24", [{ kind: "listen", reason: "malformed", count: 1 }]);
  await countProblems(db, "2026-12-24", []);
  expect(db.raw.prepare("SELECT * FROM intake_problems ORDER BY kind").all()).toEqual([
    { day: "2026-12-24", kind: "listen", reason: "malformed", count: 3 },
    { day: "2026-12-24", kind: "request", reason: "failed_tries", count: 3 },
  ]);
});

it("sums what was lost or held back since a day, leaving out what the rules don't keep", async () => {
  const db = createTestD1();
  await countProblems(db, "2026-12-17", [{ kind: "listen", reason: "malformed", count: 40 }]);
  await countProblems(db, "2026-12-18", [{ kind: "listen", reason: "too_long", count: 1 }]);
  await countProblems(db, "2026-12-24", [
    { kind: "listen", reason: "over_daily_limit", count: 2 },
    { kind: "request", reason: "failed_tries", count: 4 },
    { kind: "action", reason: "not_kept", count: 100 },
  ]);
  expect(await sumProblemsSince(db, "2026-12-18")).toBe(7);
  expect(await sumProblemsSince(db, "2026-12-25")).toBe(0);
});

it("counts the new listens of a day", async () => {
  const db = createTestD1();
  expect(await readIntakeDay(db, "2026-12-24")).toEqual({ newListens: 0, newUnknownListens: 0 });
  await addToIntakeDay(db, "2026-12-24", { newListens: 3, newUnknownListens: 1 });
  await addToIntakeDay(db, "2026-12-24", { newListens: 2, newUnknownListens: 0 });
  await addToIntakeDay(db, "2026-12-25", { newListens: 9, newUnknownListens: 9 });
  expect(await readIntakeDay(db, "2026-12-24")).toEqual({ newListens: 5, newUnknownListens: 1 });
});

it("gives the statement that lists every problem from a day on, `not_kept` included", async () => {
  const db = createTestD1();
  await countProblems(db, "2026-12-19", [{ kind: "listen", reason: "failed", count: 9 }]);
  await countProblems(db, "2026-12-20", [{ kind: "listen", reason: "not_kept", count: 4 }]);
  await countProblems(db, "2026-12-21", [{ kind: "action", reason: "malformed", count: 1 }]);
  expect(db.raw.prepare(intakeProblemsSince("2026-12-20")).all()).toEqual([
    { day: "2026-12-20", kind: "listen", reason: "not_kept", count: 4 },
    { day: "2026-12-21", kind: "action", reason: "malformed", count: 1 },
  ]);
});

it("refuses a day that isn't a date, since it is written into the statement", () => {
  expect(() => intakeProblemsSince("x'; DROP TABLE plays; --")).toThrow();
});
