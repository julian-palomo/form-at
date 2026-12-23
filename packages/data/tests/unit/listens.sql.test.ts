import { expect, it } from "vitest";
import { LISTENS_REPORT } from "~/listens";
import { seedListens } from "../helpers/listensFixture";
import { createTestD1 } from "../helpers/sqliteD1";

it("the report's statements run, and count listens like every other read", () => {
  const db = createTestD1();
  seedListens(db);
  const rows = (sql: string) => db.raw.prepare(sql).all();

  expect(rows(LISTENS_REPORT.perSet)).toMatchObject([
    { set_id: "set-002-til", plays: 5, total_seconds: 1105, avg_seconds: 221 },
    { set_id: "not-in-the-catalogue", plays: 2, total_seconds: 310, avg_seconds: 155 },
  ]);
  expect(rows(LISTENS_REPORT.totals)).toMatchObject([
    { plays: 7, unique_sets: 2, countries: 4, total_seconds: 1415, avg_seconds: 202 },
  ]);
  expect(rows(LISTENS_REPORT.countries)).toContainEqual({
    country: "ES",
    plays: 1,
    total_seconds: 150,
  });
  expect(rows(LISTENS_REPORT.matrix)).toHaveLength(5);
  expect(rows(LISTENS_REPORT.daily)).toHaveLength(7);
});
