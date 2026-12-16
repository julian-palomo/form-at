// @vitest-environment node
import { describe, expect, it } from "vitest";
import { insertEvent } from "~/routes/api/event";
import { createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// Runs the endpoint's INSERT against the real schema, so a column the
// statement names and `schema.sql` lacks fails here.

type Row = {
  event_type: string;
  set_id: string | null;
  is_standalone: number;
  created_at: number;
  place: string | null;
};

function rows(db: ReturnType<typeof createTestD1>): Row[] {
  return db.raw
    .prepare("SELECT event_type, set_id, is_standalone, created_at, place FROM events ORDER BY id")
    .all() as Row[];
}

describe("insertEvent", () => {
  it("stores a share tap with the place it happened", async () => {
    const db = createTestD1();
    await insertEvent(
      db,
      { eventType: "share_click", setId: "set-x", isStandalone: true, place: "card" },
      1_700_000_000_000,
    );
    expect(rows(db)).toEqual([
      {
        event_type: "share_click",
        set_id: "set-x",
        is_standalone: 1,
        created_at: 1_700_000_000_000,
        place: "card",
      },
    ]);
  });

  it("stores an event with no place as before, the place empty", async () => {
    const db = createTestD1();
    await insertEvent(
      db,
      { eventType: "app_launch", setId: null, isStandalone: false, place: null },
      5,
    );
    expect(rows(db)).toEqual([
      { event_type: "app_launch", set_id: null, is_standalone: 0, created_at: 5, place: null },
    ]);
  });
});
