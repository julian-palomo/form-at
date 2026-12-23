// @vitest-environment node
import { sets as snapshot } from "@form-at/data/sets";
import { beforeEach, describe, expect, it } from "vitest";
import { resolveKnownSet } from "~/data/sets";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// Deleting a set and uploading it again under the same id leaves its deletion
// record in place, next to the new row. Against real SQLite, built from
// schema.sql, so both tables are really there.

const set = snapshot[0];
if (!set) throw new Error("snapshot is empty");

let db: TestD1;

const logDeletion = (id: string) =>
  db.raw
    .prepare(
      "INSERT INTO admin_deleted_sets (deleted_at, deleted_by_email, play_count_at_deletion, set_id, title, artist, date, src, created_at) VALUES (1, 'a@example.com', 0, ?, 't', 'a', '2026-12-05', 'x', 0)",
    )
    .run(id);

const upload = (id: string, duration: string) =>
  db.raw
    .prepare(
      "INSERT INTO sets (id, title, artist, date, duration, src, created_at) VALUES (?, 't', 'a', '2026-12-05', ?, 'x', 2)",
    )
    .run(id, duration);

beforeEach(() => {
  db = createTestD1();
});

describe("resolveKnownSet on SQLite", () => {
  it("knows a set that was deleted and uploaded again, by its new length", async () => {
    logDeletion(set.id);
    upload(set.id, "0:59:00");
    expect(await resolveKnownSet(db, set.id)).toEqual({ duration: "0:59:00" });
  });

  it("knows one that isn't in the snapshot yet", async () => {
    logDeletion("set-new");
    upload("set-new", "1:00:00");
    expect(await resolveKnownSet(db, "set-new")).toEqual({ duration: "1:00:00" });
  });

  it("still refuses a deleted set whose copy stays in the snapshot", async () => {
    logDeletion(set.id);
    expect(await resolveKnownSet(db, set.id)).toBeNull();
  });
});
