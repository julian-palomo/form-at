#!/usr/bin/env tsx
/**
 * Pulls all play analytics from the production Cloudflare D1 database
 * and prints a summary report to the terminal.
 *
 * Usage:
 *   pnpm stats              # full report
 *   pnpm stats --raw        # also dump the raw JSON for each section
 */

import { execFileSync } from "node:child_process";
import { LISTENS_REPORT } from "@form-at/data/listens";

const DB = "form-at-analytics";
const RAW = process.argv.includes("--raw");

type Row = Record<string, string | number>;

function query(sql: string): Row[] {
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

const fmtDuration = (value: string | number) => {
  const s = Number(value);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${sec}s` : `${sec}s`;
};

const fmtDate = (ms: string | number) => {
  if (!ms) return "—";
  const d = new Date(Number(ms));
  return Number.isNaN(d.getTime()) ? "—" : d.toISOString().slice(0, 16).replace("T", " ");
};

const pad = (str: string | number, n: number) => String(str).padEnd(n);

function section(title: string) {
  console.log(`\n\x1b[1m── ${title} ──────────────────────────────\x1b[0m`);
}

// ── Per-set stats ──────────────────────────────────────────────────────────
section("PER-SET STATS");
const perSet = query(LISTENS_REPORT.perSet);

console.log(
  `${pad("set_id", 30)} ${pad("artist", 14)} ${pad("plays", 7)} ${pad("total", 12)} ${pad("avg", 10)} ${pad("first", 17)} ${pad("last", 17)}`,
);
for (const r of perSet) {
  console.log(
    `${pad(r.set_id, 30)} ${pad(r.set_artist, 14)} ${pad(r.plays, 7)} ${pad(fmtDuration(r.total_seconds), 12)} ${pad(fmtDuration(r.avg_seconds), 10)} ${pad(fmtDate(r.first_play), 17)} ${pad(fmtDate(r.last_play), 17)}`,
  );
}

// ── Totals ─────────────────────────────────────────────────────────────────
section("OVERALL TOTALS");
const totals = query(LISTENS_REPORT.totals)[0];
if (!totals) throw new Error("The totals came back with no row");
console.log(`plays:           ${totals.plays}`);
console.log(`unique sets:     ${totals.unique_sets}`);
console.log(`countries:       ${totals.countries}`);
console.log(`total listened:  ${fmtDuration(totals.total_seconds)}`);
console.log(`avg per play:    ${fmtDuration(totals.avg_seconds)}`);

// ── Countries ──────────────────────────────────────────────────────────────
section("BY COUNTRY");
const countries = query(LISTENS_REPORT.countries);
for (const r of countries) {
  console.log(`${pad(r.country, 6)} ${pad(r.plays, 6)} plays   ${fmtDuration(r.total_seconds)}`);
}

// ── Country × set ──────────────────────────────────────────────────────────
section("COUNTRY × SET");
const matrix = query(LISTENS_REPORT.matrix);
for (const r of matrix) {
  console.log(`${pad(r.set_id, 30)} ${pad(r.country, 6)} ${r.plays}`);
}

// ── Daily breakdown ────────────────────────────────────────────────────────
section("BY DAY");
const daily = query(LISTENS_REPORT.daily);
for (const r of daily) {
  console.log(`${pad(r.day, 12)} ${pad(r.plays, 6)} plays   ${fmtDuration(r.total_seconds)}`);
}

if (RAW) {
  section("RAW DATA");
  console.log(JSON.stringify({ perSet, totals, countries, matrix, daily }, null, 2));
}

console.log();
