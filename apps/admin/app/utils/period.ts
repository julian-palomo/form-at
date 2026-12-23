// The Overview's fixed comparison window: the eight whole weeks, Monday to
// Sunday in UTC, that end on the last Sunday before today. The last four are
// compared with the four before. The current week is left out because an
// unfinished week always reads as a drop.

const DAY_MS = 86_400_000;
export const PERIOD_DAYS = 56;
const WEEK_DAYS = 7;

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export type Period = {
  /** First day, a Monday. */
  startDay: string;
  /** Last day, a Sunday. */
  endDay: string;
  /** First day of the last four weeks. */
  midDay: string;
  /** Every day of the period, oldest first. */
  days: string[];
  startMs: number;
  midMs: number;
  /** The first instant after the period: queries use `< endMs`. */
  endMs: number;
};

/** When today and this week started, in UTC: the days and weeks the charts draw. */
export function liveBounds(now: Date): { dayMs: number; weekMs: number } {
  const dayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysSinceMonday = (now.getUTCDay() + 6) % WEEK_DAYS;
  return { dayMs, weekMs: dayMs - daysSinceMonday * DAY_MS };
}

export function overviewPeriod(now: Date): Period {
  const endMs = liveBounds(now).weekMs;
  const startMs = endMs - PERIOD_DAYS * DAY_MS;
  const midMs = endMs - (PERIOD_DAYS / 2) * DAY_MS;
  return {
    startDay: isoDay(startMs),
    endDay: isoDay(endMs - DAY_MS),
    midDay: isoDay(midMs),
    days: Array.from({ length: PERIOD_DAYS }, (_, i) => isoDay(startMs + i * DAY_MS)),
    startMs,
    midMs,
    endMs,
  };
}

/** One value per day of the period: the row's count, or 0 on a day with no row. */
export function fillDays(period: Period, rows: { day: string; count: number }[]): number[] {
  const byDay = new Map(rows.map((row) => [row.day, row.count]));
  return period.days.map((day) => byDay.get(day) ?? 0);
}

export type WeekValue = {
  /** The sum of the days that were read; null when none was. */
  value: number | null;
  /** How many of the week's seven days were read. Under seven, the week is incomplete. */
  daysRead: number;
};

/** Sums a daily series by week. A day that is null was not read, and is never counted as 0. */
export function toWeeks(daily: (number | null)[]): WeekValue[] {
  const weeks: WeekValue[] = [];
  for (let start = 0; start < daily.length; start += WEEK_DAYS) {
    const read = daily.slice(start, start + WEEK_DAYS).filter((value) => value !== null);
    weeks.push({ value: sumRead(read), daysRead: read.length });
  }
  return weeks;
}

/** The earlier half and the later half of a series. */
export function halves<T>(series: T[]): [T[], T[]] {
  const middle = series.length / 2;
  return [series.slice(0, middle), series.slice(middle)];
}

/** The sum, or null when any value was not read. */
export function sumIfComplete(values: (number | null)[]): number | null {
  let total = 0;
  for (const value of values) {
    if (value === null) return null;
    total += value;
  }
  return total;
}

/** The sum of the values that were read, or null when none was. */
export function sumRead(values: (number | null)[]): number | null {
  const read = values.filter((value) => value !== null);
  return read.length === 0 ? null : read.reduce((total, value) => total + value, 0);
}
