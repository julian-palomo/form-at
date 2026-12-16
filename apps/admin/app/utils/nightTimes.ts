// Turns a night's timestamps into what its two time charts draw: tickets
// sold per day and people who came in per half hour, both on Glasgow's
// clock, daylight saving included. Runs on the server, so no list of
// timestamps reaches the browser.

const DAY_MS = 86_400_000;
const HALF_HOUR_MS = 1_800_000;

// Numbers only, so nothing rests on how a runtime spells a month or a day.
const GLASGOW = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function glasgowParts(ms: number): { day: string; clock: string } {
  const parts = GLASGOW.formatToParts(new Date(ms));
  const part = (type: string) => parts.find((found) => found.type === type)?.value ?? "";
  const day = `${part("year")}-${part("month")}-${part("day")}`;
  const clock = `${part("hour")}:${part("minute")}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(clock)) {
    throw new Error("a time could not be read on Glasgow's clock");
  }
  return { day, clock };
}

const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

/** "£10", "£12.50". */
const pounds = (pence: number) =>
  pence % 100 === 0 ? `£${pence / 100}` : `£${(pence / 100).toFixed(2)}`;

export type SoldRow = {
  /** When the order was paid, unix ms. */
  paidAt: number;
  /** Tickets in the order. */
  quantity: number;
  /** The tier's place in the sale: 1 sells first. */
  sortOrder: number;
  pricePence: number;
};

type ChartMark = { index: number; label: string };

export type SoldDays = {
  /** One entry per day, oldest first; a day with no sale is 0. */
  days: { day: string; tickets: number }[];
  /** The day each tier after the first got its first paid order. */
  marks: ChartMark[];
  tickets: number;
};

/**
 * Tickets of paid orders per Glasgow day, from the day of the first to the
 * day of `untilMs`, or to the last order's day when that is later. Null with
 * no paid order.
 */
export function toSoldDays(rows: readonly SoldRow[], untilMs: number): SoldDays | null {
  if (rows.length === 0) return null;
  const perDay = new Map<string, number>();
  const firstDayOfTier = new Map<number, { day: string; paidAt: number; pricePence: number }>();
  for (const row of rows) {
    const { day } = glasgowParts(row.paidAt);
    perDay.set(day, (perDay.get(day) ?? 0) + row.quantity);
    const known = firstDayOfTier.get(row.sortOrder);
    if (!known || row.paidAt < known.paidAt) {
      firstDayOfTier.set(row.sortOrder, { day, paidAt: row.paidAt, pricePence: row.pricePence });
    }
  }
  const sorted = [...perDay.keys()].sort();
  const first = sorted[0];
  const lastSold = sorted[sorted.length - 1];
  if (first === undefined || lastSold === undefined) return null;
  const until = glasgowParts(untilMs).day;
  const last = until > lastSold ? until : lastSold;

  const days: SoldDays["days"] = [];
  for (let day = first; day <= last; day = nextDay(day)) {
    days.push({ day, tickets: perDay.get(day) ?? 0 });
  }
  const firstTier = Math.min(...firstDayOfTier.keys());
  const marks = [...firstDayOfTier.entries()]
    .filter(([sortOrder]) => sortOrder !== firstTier)
    .sort(([a], [b]) => a - b)
    .map(([, tier]) => ({
      index: days.findIndex((entry) => entry.day === tier.day),
      label: `${pounds(tier.pricePence)} opens`,
    }));
  return { days, marks, tickets: rows.reduce((total, row) => total + row.quantity, 0) };
}

export type CameIn = {
  /** One entry per half hour, earliest first, named by its start on Glasgow's clock. */
  slots: { start: string; people: number }[];
  people: number;
};

/**
 * People per half hour from the first to the last, an empty half hour as 0.
 * Glasgow is a whole number of hours from UTC, so a half hour there is a
 * half hour here. Null when nobody came in.
 */
export function toCameIn(timestamps: readonly number[]): CameIn | null {
  if (timestamps.length === 0) return null;
  const perSlot = new Map<number, number>();
  for (const ms of timestamps) {
    const slot = Math.floor(ms / HALF_HOUR_MS);
    perSlot.set(slot, (perSlot.get(slot) ?? 0) + 1);
  }
  const first = Math.min(...perSlot.keys());
  const last = Math.max(...perSlot.keys());
  const slots: CameIn["slots"] = [];
  for (let slot = first; slot <= last; slot += 1) {
    slots.push({
      start: glasgowParts(slot * HALF_HOUR_MS).clock,
      people: perSlot.get(slot) ?? 0,
    });
  }
  return { slots, people: timestamps.length };
}

/**
 * The hours a night's door can be counted in: from the start of its day to
 * noon UTC of the day after, when the night counts as over. A scan or a door
 * sale outside it (a test days before) is not someone coming in.
 */
export function nightWindow(date: string): { fromMs: number; toMs: number } {
  const fromMs = Date.parse(`${date}T00:00:00Z`);
  return { fromMs, toMs: fromMs + DAY_MS + DAY_MS / 2 };
}
