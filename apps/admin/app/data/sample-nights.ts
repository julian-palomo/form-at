// The Nights page's made-up past night, shown only when the app runs outside
// Cloudflare (plain `vite dev`, the e2e server). Every figure is invented and
// agrees with the others: 131 tickets paid for, 123 of them scanned, 41
// people who paid at the door.
import type { EventOrder } from "@form-at/data/tickets";
import type { NightMoney, Repeat } from "~/data/nights";
import type { LastNight } from "~/data/overview";
import type { CameIn, SoldDays } from "~/utils/nightTimes";

export const SAMPLE_PAST_NIGHT_ID = "format-003";

const FIRST_SALE_DAY = Date.UTC(2026, 7, 3);
const DAY_MS = 86_400_000;
const MINUTE = 60_000;

// One entry per day from the first sale to the day of the night: 131 in all.
const SOLD_EACH_DAY = [
  9, 4, 2, 1, 3, 2, 1, 2, 1, 2, 3, 2, 1, 2, 3, 2, 4, 3, 5, 4, 6, 7, 9, 12, 17, 24,
];
// One entry per half hour from 23:00: 164 in all.
const CAME_IN_EACH_HALF_HOUR = [11, 24, 46, 38, 23, 13, 6, 3];
const HALF_HOUR_STARTS = ["23:00", "23:30", "00:00", "00:30", "01:00", "01:30", "02:00", "02:30"];

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export const SAMPLE_PAST_WENT: LastNight = {
  eventId: SAMPLE_PAST_NIGHT_ID,
  paid: 131,
  checkedIn: 123,
  door: { cash: 26, card: 15 },
};

export const SAMPLE_PAST_MONEY: NightMoney = {
  tiers: [
    { name: "early", pricePence: 800, tickets: 13, pence: 10_400 },
    { name: "second", pricePence: 1000, tickets: 15, pence: 15_000 },
    { name: "general", pricePence: 1200, tickets: 103, pence: 123_600 },
  ],
  door: { cash: { people: 26, pence: 31_200 }, card: { people: 15, pence: 18_000 } },
  onlinePence: 149_000,
};

export const SAMPLE_PAST_SOLD: SoldDays = {
  days: SOLD_EACH_DAY.map((tickets, index) => ({
    day: new Date(FIRST_SALE_DAY + index * DAY_MS).toISOString().slice(0, 10),
    tickets,
  })),
  marks: [
    { index: 5, label: "£10 opens" },
    { index: 16, label: "£12 opens" },
  ],
  tickets: sum(SOLD_EACH_DAY),
};

export const SAMPLE_PAST_CAME_IN: CameIn = {
  slots: CAME_IN_EACH_HALF_HOUR.map((people, index) => ({
    start: HALF_HOUR_STARTS[index] ?? "",
    people,
  })),
  people: sum(CAME_IN_EACH_HALF_HOUR),
};

export const SAMPLE_PAST_REPEAT: Repeat = { kind: "first" };

const PAID_AT = Date.UTC(2026, 7, 20, 18, 5);

export const SAMPLE_PAST_ORDERS: EventOrder[] = [
  {
    orderId: "sample-past-2",
    name: "Rory Fraser",
    email: "rory@example.com",
    tierName: "general",
    quantity: 2,
    amountPence: 2400,
    createdAt: PAID_AT + DAY_MS - 2 * MINUTE,
    paidAt: PAID_AT + DAY_MS,
    expiresAt: PAID_AT + DAY_MS + 33 * MINUTE,
    status: "paid",
    ticketsIn: 2,
  },
  {
    orderId: "sample-past-1",
    name: "Eilidh Kerr",
    email: "eilidh@example.com",
    tierName: "second",
    quantity: 1,
    amountPence: 1000,
    createdAt: PAID_AT - 2 * MINUTE,
    paidAt: PAID_AT,
    expiresAt: PAID_AT + 33 * MINUTE,
    status: "paid",
    ticketsIn: 0,
  },
];
