import type { SetStats } from "@form-at/data/set-stats";
import type { OverallStats } from "~/data/set-stats";

// What `/api/figures` answers, checked before a page draws it: a page left open
// across a deploy can be asking a newer server.

const isNumber = (raw: unknown): raw is number => typeof raw === "number";
const isMoment = (raw: unknown): raw is number | null => raw === null || isNumber(raw);
const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === "object" && raw !== null;

export const isOverallStats = (raw: unknown): raw is OverallStats =>
  isRecord(raw) &&
  isNumber(raw.totalPlays) &&
  isNumber(raw.totalSeconds) &&
  isNumber(raw.countryCount) &&
  typeof raw.isSampleData === "boolean";

export const isSetStats = (raw: unknown): raw is SetStats =>
  isRecord(raw) &&
  isNumber(raw.playCount) &&
  isNumber(raw.totalSeconds) &&
  isNumber(raw.avgSeconds) &&
  isNumber(raw.countryCount) &&
  isMoment(raw.firstPlay) &&
  isMoment(raw.lastPlay) &&
  Array.isArray(raw.topCountries) &&
  raw.topCountries.every((country) => typeof country === "string") &&
  Array.isArray(raw.weeklyPlays) &&
  raw.weeklyPlays.every(isNumber);
