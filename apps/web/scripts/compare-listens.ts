#!/usr/bin/env tsx
/**
 * Puts the old count of listens beside the new one, from the production
 * Cloudflare D1 database. It only reads.
 *
 * Usage:
 *   pnpm compare-listens             # the last 7 UTC days, today included
 *   pnpm compare-listens --days 14
 */

import { printComparison } from "./compareListens";
import { query } from "./d1Query";

const flag = process.argv.indexOf("--days");
const days = flag === -1 ? 7 : Number(process.argv[flag + 1]);

printComparison(query, Date.now(), days, (line) => console.log(line));
