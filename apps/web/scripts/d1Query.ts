import { execFileSync } from "node:child_process";

const DB = "form-at-analytics";

export type Row = Record<string, string | number | null>;

/** Runs one read on the production D1 database through wrangler and returns its rows. */
export function query(sql: string): Row[] {
  // The SQL goes to wrangler as one argument, with no shell in between, so
  // nothing in it needs escaping. Never rebuild this as a command string:
  // quoting SQL for a shell by hand is how quotes, backslashes and `$` break
  // out. Whitespace is collapsed only to keep wrangler's echo readable.
  const oneLine = sql.replace(/\s+/g, " ").trim();
  const out = execFileSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", DB, "--remote", "--json", "--command", oneLine],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const start = out.indexOf("[");
  if (start === -1) throw new Error(`No JSON in wrangler output:\n${out}`);
  const parsed: unknown = JSON.parse(out.slice(start));
  const first: unknown = Array.isArray(parsed) ? parsed[0] : undefined;
  if (!first || typeof first !== "object" || !("results" in first) || !Array.isArray(first.results))
    throw new Error(`No results in wrangler output:\n${out}`);
  return first.results as Row[];
}
