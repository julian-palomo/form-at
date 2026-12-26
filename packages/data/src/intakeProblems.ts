// What `POST /api/collect` couldn't store, counted by UTC day, kind and reason,
// and the new listens of each day, which the daily ceilings count on. No
// content of a message is kept. None of these catches: a failed statement
// throws, and the caller decides what that means.
import type { IntakeProblem } from "./intake";

/** Adds a request's problems to the day's counts: one statement for each kind and reason. */
export async function countProblems(
  db: D1Database,
  day: string,
  problems: IntakeProblem[],
): Promise<void> {
  for (const { kind, reason, count } of problems) {
    await db
      .prepare(
        `INSERT INTO intake_problems (day, kind, reason, count) VALUES (?, ?, ?, ?)
         ON CONFLICT (day, kind, reason) DO UPDATE SET count = count + excluded.count`,
      )
      .bind(day, kind, reason, count)
      .run();
  }
}

/**
 * The times storing went wrong from a UTC day on: a count of times, not of
 * messages, because a message held back is counted on each try and may be
 * stored later. `not_kept` is left out: the app's rules leave those out.
 */
export async function sumProblemsSince(db: D1Database, day: string): Promise<number> {
  const row = await db
    .prepare(
      "SELECT COALESCE(SUM(count), 0) AS total FROM intake_problems WHERE day >= ? AND reason != 'not_kept'",
    )
    .bind(day)
    .first<{ total: number }>();
  if (!row) throw new Error("intake problems returned no row");
  return row.total;
}

type IntakeDay = { newListens: number; newUnknownListens: number };

/** The new listens stored on a UTC day; `newUnknownListens` are those of sets the server didn't know. */
export async function readIntakeDay(db: D1Database, day: string): Promise<IntakeDay> {
  const row = await db
    .prepare(
      "SELECT new_listens AS newListens, new_unknown_listens AS newUnknownListens FROM intake_days WHERE day = ?",
    )
    .bind(day)
    .first<IntakeDay>();
  return row ?? { newListens: 0, newUnknownListens: 0 };
}

export async function addToIntakeDay(db: D1Database, day: string, added: IntakeDay): Promise<void> {
  await db
    .prepare(
      `INSERT INTO intake_days (day, new_listens, new_unknown_listens) VALUES (?, ?, ?)
       ON CONFLICT (day) DO UPDATE SET
         new_listens = new_listens + excluded.new_listens,
         new_unknown_listens = new_unknown_listens + excluded.new_unknown_listens`,
    )
    .bind(day, added.newListens, added.newUnknownListens)
    .run();
}

/**
 * The statement that lists every problem from a UTC day on, `not_kept`
 * included, for `pnpm compare-listens`. It goes through wrangler, which binds
 * no values, so the day is written into the text and must be a date.
 */
export function intakeProblemsSince(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("intakeProblemsSince takes YYYY-MM-DD");
  return `SELECT day, kind, reason, count FROM intake_problems
          WHERE day >= '${day}' ORDER BY day, kind, reason`;
}
