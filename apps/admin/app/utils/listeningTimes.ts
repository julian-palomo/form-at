const HOUR_MS = 3_600_000;
// Built once: the date and the hour, 0 to 23, in Glasgow, as numbers only, so
// nothing rests on how a runtime spells a day's name.
const GLASGOW = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  hourCycle: "h23",
});

export type ListeningTimes = {
  /** Listens started on each day of the week, Monday first. */
  byWeekday: number[];
  /** Listens started in each hour of the day, 0 to 23. */
  byHour: number[];
  listens: number;
};

/**
 * Listens counted by the whole hour they started in (hours since the epoch),
 * as days of the week and hours of the day in Glasgow time, daylight saving
 * included. The period the rows come from is cut in UTC, so in summer time
 * its first Glasgow hour is missing and one hour past its end is in: each
 * day of the week is in it the same number of times to within an hour.
 */
export function toListeningTimes(rows: { hour: number; n: number }[]): ListeningTimes {
  const byWeekday = Array<number>(7).fill(0);
  const byHour = Array<number>(24).fill(0);
  let listens = 0;
  for (const row of rows) {
    const parts = GLASGOW.formatToParts(new Date(row.hour * HOUR_MS));
    const part = (type: string) => Number(parts.find((found) => found.type === type)?.value);
    const hour = part("hour");
    // Monday first: getUTCDay counts from Sunday.
    const weekday =
      (new Date(Date.UTC(part("year"), part("month") - 1, part("day"))).getUTCDay() + 6) % 7;
    if (Number.isNaN(weekday) || !(hour >= 0 && hour <= 23)) {
      throw new Error("a listen's hour could not be read in Glasgow time");
    }
    byWeekday[weekday] = (byWeekday[weekday] ?? 0) + row.n;
    byHour[hour] = (byHour[hour] ?? 0) + row.n;
    listens += row.n;
  }
  return { byWeekday, byHour, listens };
}
