// @vitest-environment node
import { expect, it } from "vitest";
import { fetchPlayStats } from "~/data/admin-stats";
import { createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

it("counts offline and online listens, not the segments they were stored as", async () => {
  const db = createTestD1();
  const segment = (session: string | null, offline: 0 | 1 | null) =>
    db.raw
      .prepare(
        "INSERT INTO plays (set_id, set_title, set_artist, started_at, listened_seconds, is_offline, session_id) VALUES ('a', 't', 'a', ?, 60, ?, ?)",
      )
      .run(Date.now(), offline, session);

  for (let i = 0; i < 5; i++) segment("long", 0);
  segment("mixed", 0);
  segment("mixed", 1);
  segment(null, null);

  expect(await fetchPlayStats(db)).toMatchObject({
    total: 3,
    offlineCount: 1,
    onlineCount: 1,
    excludedCount: 1,
  });
});

it("is all zeros with no listens", async () => {
  expect(await fetchPlayStats(createTestD1())).toMatchObject({
    total: 0,
    offlineCount: 0,
    onlineCount: 0,
    excludedCount: 0,
  });
});
