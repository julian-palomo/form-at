import { intakeProblemsSince } from "@form-at/data/intakeProblems";
import { listensComparison } from "@form-at/data/listens";
import type { Row } from "./d1Query";

const DAY_MS = 86_400_000;

const when = (ms: Row[string]) => {
  const at = new Date(Number(ms));
  return Number.isNaN(at.getTime()) ? "" : at.toISOString().slice(0, 16).replace("T", " ");
};

/** Rows as columns, each as wide as its longest value. */
function table(columns: string[], rows: Row[], print: (line: string) => void): void {
  if (rows.length === 0) {
    print("  none");
    return;
  }
  const cells = rows.map((row) => columns.map((column) => String(row[column] ?? "")));
  const widths = columns.map((column, i) =>
    Math.max(column.length, ...cells.map((row) => row[i]?.length ?? 0)),
  );
  const line = (row: string[]) =>
    `  ${row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join("  ")}`;
  print(line(columns));
  for (const row of cells) print(line(row));
}

/**
 * Prints the old count of listens beside the new one for the last `days` UTC
 * days, today included. It states what the statements measured and no cause.
 * `query` runs one statement and returns its rows.
 */
export function printComparison(
  query: (sql: string) => Row[],
  now: number,
  days: number,
  print: (line: string) => void,
): void {
  if (!Number.isInteger(days) || days < 1 || days > 90) {
    throw new Error("--days takes a whole number from 1 to 90");
  }
  const from = Math.floor(now / DAY_MS) * DAY_MS - (days - 1) * DAY_MS;
  const statements = listensComparison(from, now);
  const section = (title: string, notes: string[] = []) => {
    print("");
    print(title);
    for (const note of notes) print(`  ${note}`);
  };

  print(`Run at ${when(now)} UTC, listens started from ${when(from)} UTC.`);
  print("Each section is its own read, so one arriving meanwhile can be in one and not another.");
  print("Only listens that carry an id are compared. The old way is the segments stored");
  print("for an id, added up; the new way is the listen's one row. A listen is placed by");
  print("the start in its row when it has one, else by when its first segment arrived.");

  section("BY DAY THE LISTEN STARTED", [
    "listens = those that count; seconds = of every listen, counted or not.",
    "The old seconds here are not the per-day seconds the admin and `pnpm stats` show:",
    "those go by the day each segment was stored and include rows with no id.",
  ]);
  table(
    ["day", "old_listens", "old_seconds", "new_listens", "new_seconds"],
    query(statements.byDay),
    print,
  );

  section("IN BOTH, OR IN ONE ONLY", [
    "These figures don't say why a listen is on one side only. `only in plays` holds,",
    "with nothing here to tell them apart: phones on an older build (segments carry no",
    "app version), reports not arrived or refused, and ids whose segments are under",
    "another set than their row.",
  ]);
  table(["side", "n", "old_counted", "new_counted"], query(statements.pairs), print);

  section("IN BOTH: OLD SECONDS MINUS NEW SECONDS");
  table(["band", "n", "seconds"], query(statements.apart), print);

  section("IN BOTH: THE 20 FURTHEST APART");
  table(
    ["id", "set_id", "old_seconds", "new_seconds", "seq", "app_version"],
    query(statements.furthest),
    print,
  );

  section("IN ONE ONLY: THE 20 EARLIEST OF EACH");
  table(
    ["side", "id", "set_id", "started", "seconds"],
    query(statements.onlyOne).map((row) => ({ ...row, started: when(row.started) })),
    print,
  );

  section("LEFT OUT OR PAIRED APART", [
    "The first two count ids with any segment in these days and rows started in them,",
    "whether or not they are in the sections above.",
  ]);
  const overSets = query(statements.idsOverSets)[0];
  print(`  Ids with segments under more than one set: ${overSets?.ids_over_sets ?? "not read"}`);
  print(
    `  Rows whose set differs from a segment's of the same id: ${overSets?.rows_with_another_set ?? "not read"}`,
  );
  print(
    `  Left out as possibly still going: ${query(statements.stillGoing)[0]?.n ?? "not read"} (the server last heard of them within 10 minutes of the run)`,
  );

  section("INTAKE PROBLEMS, BY UTC DAY", [
    "A count of times, not of listens: a message held back is counted on each try.",
    "`not_kept` is what the app's rules leave out, not a failure.",
  ]);
  table(
    ["day", "kind", "reason", "count"],
    query(intakeProblemsSince(new Date(from).toISOString().slice(0, 10))),
    print,
  );
}
