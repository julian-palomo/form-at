// @vitest-environment node
import { expect, it } from "vitest";
import { readOverallStats } from "~/data/set-stats";
import { seedListens } from "../../../../../packages/data/tests/helpers/listensFixture";
import { createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

it("gives the site's totals from every listen that counts", async () => {
  const db = createTestD1();
  seedListens(db);
  expect(await readOverallStats(db)).toEqual({
    totalPlays: 6,
    totalSeconds: 1415,
    countryCount: 4,
    isSampleData: false,
  });
});

it("is null with no listens, never a row of zeros", async () => {
  expect(await readOverallStats(createTestD1())).toBeNull();
});
