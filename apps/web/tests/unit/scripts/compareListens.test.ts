// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { printComparison } from "../../../scripts/compareListens";

const MINUTE = 60_000;
const NOW = Date.UTC(2026, 11, 24, 12);
const DAY_22 = Date.UTC(2026, 11, 22, 10);

function database(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE plays (id INTEGER PRIMARY KEY, set_id TEXT, started_at INTEGER,
      listened_seconds INTEGER, session_id TEXT);
    CREATE TABLE listens (id TEXT PRIMARY KEY, set_id TEXT, started_at INTEGER,
      listened_seconds INTEGER, seq INTEGER, app_version TEXT, received_at INTEGER);
    CREATE TABLE intake_problems (day TEXT, kind TEXT, reason TEXT, count INTEGER);
  `);
  const segment = db.prepare(
    "INSERT INTO plays (set_id, started_at, listened_seconds, session_id) VALUES ('set-a', ?, ?, ?)",
  );
  segment.run(DAY_22, 300, "different");
  segment.run(DAY_22, 100, "only-old");
  segment.run(NOW - 3 * MINUTE, 120, "going");
  db.prepare("INSERT INTO listens VALUES ('different', 'set-a', ?, 240, 3, 'abc1234', ?)").run(
    DAY_22,
    DAY_22 + 5 * MINUTE,
  );
  db.prepare("INSERT INTO intake_problems VALUES ('2026-12-22', 'listen', 'failed', 2)").run();
  db.prepare("INSERT INTO intake_problems VALUES ('2026-12-01', 'listen', 'failed', 7)").run();
  return db;
}

it("prints every section with its figures, and the time of the run", () => {
  const db = database();
  const lines: string[] = [];
  printComparison(
    (sql) => db.prepare(sql).all() as Record<string, string | number | null>[],
    NOW,
    7,
    (line) => lines.push(line),
  );
  const text = lines.join("\n");

  expect(text).toContain("Run at 2026-12-24 12:00 UTC");
  expect(text).toContain("from 2026-12-18 00:00 UTC");
  expect(text).toMatch(/2026-12-22\s+2\s+400\s+1\s+240/);
  expect(text).toMatch(/both\s+1\s+1\s+1/);
  expect(text).toMatch(/only in plays\s+1\s+1\s+0/);
  expect(text).toMatch(/60 or more\s+1\s+60/);
  expect(text).toMatch(/different\s+set-a\s+300\s+240\s+3\s+abc1234/);
  expect(text).toMatch(/only in plays\s+only-old\s+set-a\s+2026-12-22 10:00\s+100/);
  expect(text).toContain("Ids with segments under more than one set: 0");
  expect(text).toContain("Rows whose set differs from a segment's of the same id: 0");
  expect(text).toContain("Left out as possibly still going: 1");
  expect(text).toMatch(/2026-12-22\s+listen\s+failed\s+2/);
  expect(text).not.toMatch(/2026-12-01/);
});

it("refuses a number of days that isn't a whole number from 1 to 90", () => {
  const none = () => [];
  expect(() => printComparison(none, NOW, 0, () => {})).toThrow();
  expect(() => printComparison(none, NOW, 2.5, () => {})).toThrow();
  expect(() => printComparison(none, NOW, 91, () => {})).toThrow();
});
