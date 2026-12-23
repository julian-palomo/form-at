import { expect, it } from "vitest";
import { readTopCountries } from "~/listens";
import { readSetStats } from "~/set-stats";
import { noonDaysAgo, seedListens } from "../helpers/listensFixture";
import { createTestD1 } from "../helpers/sqliteD1";

it("orders a set's countries by listens, not by how many segments each was stored as", async () => {
  const db = createTestD1();
  const segment = (set: string, country: string, session: string | null) =>
    db.raw
      .prepare(
        "INSERT INTO plays (set_id, set_title, set_artist, country, started_at, listened_seconds, session_id) VALUES (?, 't', 'a', ?, 1, 60, ?)",
      )
      .run(set, country, session);

  for (let i = 0; i < 5; i++) segment("a", "DE", "one-long-listen");
  segment("a", "GB", "s1");
  segment("a", "GB", null);
  segment("a", "unknown", "s2");
  segment("b", "ES", "s3");

  expect(await readTopCountries(db, "a")).toEqual(["gb", "de"]);
});

it("gives a set's figures from its listens", async () => {
  const db = createTestD1();
  seedListens(db);

  expect(await readSetStats(db, "set-002-til")).toEqual({
    playCount: 5,
    totalSeconds: 1105,
    avgSeconds: 221,
    // "unknown" counts as one, next to GB, ES and DE.
    countryCount: 4,
    firstPlay: noonDaysAgo(90),
    lastPlay: noonDaysAgo(20) + 43_140_000,
    topCountries: ["de", "es", "gb"],
    // Days 50, 30 and 20: the listen across midnight counts on the day it started.
    weeklyPlays: [0, 2, 0, 0, 1, 1, 0, 0, 0],
  });
});

it("is null for a set with no listens", async () => {
  expect(await readSetStats(createTestD1(), "set-002-til")).toBeNull();
});
