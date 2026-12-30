#!/usr/bin/env tsx
/**
 * Pulls all play analytics from the production Cloudflare D1 database
 * and prints a summary report to the terminal.
 *
 * Usage:
 *   pnpm stats              # full report
 *   pnpm stats --raw        # also dump the raw JSON for each section
 */

import { LISTENS_REPORT } from "@form-at/data/listens";
import { query } from "./d1Query";

const RAW = process.argv.includes("--raw");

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
