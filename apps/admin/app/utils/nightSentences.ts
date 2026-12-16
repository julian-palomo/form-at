// The Nights page's words: one sentence per question, returned as parts like
// the Overview's. Every sentence has a form for "nothing recorded" and one
// for "couldn't be read", and the second never contains a figure.
import type { NightMoney, Repeat } from "~/data/nights";
import type { LastNight } from "~/data/overview";
import type { CameIn, SoldDays } from "~/utils/nightTimes";
import { type Part, nightSentence, plain, plural, strong } from "~/utils/overviewSentences";

/** Under this many, a share or a busiest moment says more about chance than about people. */
const MIN_FOR_PATTERN = 20;
const LAST_DAYS = 4;

/** "£1,982" for whole pounds, "£1,250.50" otherwise. */
export function fmtMoney(pence: number): string {
  const [whole = "0", cents] = (pence / 100).toFixed(pence % 100 === 0 ? 0 : 2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  return cents ? `£${grouped}.${cents}` : `£${grouped}`;
}

const tickets = (count: number) => `${count} ${plural(count, "ticket", "tickets")}`;
const people = (count: number) => `${count} ${plural(count, "person", "people")}`;
const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sat 5 Dec" for an ISO day. */
export function fmtWeekday(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export function wentSentence(
  night: (Pick<LastNight, "paid" | "checkedIn" | "door"> & { title: string }) | null,
): Part[] {
  if (!night) return [plain("This night's numbers couldn't be read just now.")];
  return nightSentence(night);
}

export function saleSentence(
  sale: { title: string; sold: number; left: number; held: number } | null,
): Part[] {
  if (!sale) return [plain("The sale couldn't be read just now.")];
  const { title, sold, left, held } = sale;
  const parts: Part[] =
    sold === 0
      ? [
          plain(`No ticket is sold for ${title} yet. `),
          strong(String(left)),
          plain(` ${plural(left, "is", "are")} on sale online.`),
        ]
      : [
          strong(tickets(sold)),
          plain(` sold for ${title}, `),
          strong(String(left)),
          plain(" left online."),
        ];
  if (held > 0) {
    parts.push(
      plain(" "),
      strong(String(held)),
      plain(` more ${plural(held, "is", "are")} held by open checkouts.`),
    );
  }
  return parts;
}

// With no door numbers the online money stands alone: adding nothing to it
// would call it the night's total.
export function moneySentence(money: NightMoney | null): Part[] {
  if (!money) return [plain("The money couldn't be read just now.")];
  const { onlinePence, door } = money;
  if (!door) {
    return onlinePence === 0
      ? [plain("No ticket has been paid for online yet. The door numbers are unavailable.")]
      : [
          strong(fmtMoney(onlinePence)),
          plain(" from tickets sold online. The door numbers are unavailable."),
        ];
  }
  const doorPence = door.cash.pence + door.card.pence;
  if (onlinePence === 0 && doorPence === 0) {
    return [plain("Nothing has been paid for this night yet.")];
  }
  if (onlinePence === 0) {
    return [
      strong(fmtMoney(doorPence)),
      plain(" taken at the door. No ticket was paid for online."),
    ];
  }
  if (doorPence === 0) {
    return [
      strong(fmtMoney(onlinePence)),
      plain(" from tickets sold online, and nothing was taken at the door."),
    ];
  }
  return [
    strong(fmtMoney(onlinePence + doorPence)),
    plain(" in all: "),
    strong(fmtMoney(onlinePence)),
    plain(" from tickets sold online and "),
    strong(fmtMoney(doorPence)),
    plain(" at the door."),
  ];
}

export function soldSentence(sold: SoldDays | null, isPast: boolean): Part[] {
  if (!sold) return [plain("The sale days couldn't be read just now.")];
  if (sold.tickets === 0) {
    return [plain(isPast ? "No ticket was paid for online." : "No ticket has been paid for yet.")];
  }
  if (sold.tickets < MIN_FOR_PATTERN) {
    return [
      strong(tickets(sold.tickets)),
      plain(isPast ? ` ${plural(sold.tickets, "was", "were")} sold` : " sold so far"),
      plain(": too few to say when people buy."),
    ];
  }

  const best = sold.days.reduce((top, day) => (day.tickets > top.tickets ? day : top));
  const bestDay = [
    plain(" The best day was "),
    strong(fmtWeekday(best.day)),
    plain(", with "),
    strong(String(best.tickets)),
    plain("."),
  ];
  if (sold.days.length <= LAST_DAYS) {
    return [
      strong(tickets(sold.tickets)),
      plain(isPast ? " were sold." : " sold so far."),
      ...bestDay,
    ];
  }
  const late = sold.days.slice(-LAST_DAYS).reduce((total, day) => total + day.tickets, 0);
  const share = percent(late, sold.tickets);
  const lead = isPast
    ? [
        strong(share),
        plain(" of the "),
        strong(tickets(sold.tickets)),
        plain(" were sold in the "),
        strong(`last ${LAST_DAYS} days`),
        plain(" before the night."),
      ]
    : [
        strong(tickets(sold.tickets)),
        plain(" sold so far, "),
        strong(share),
        plain(" of them in the "),
        strong(`last ${LAST_DAYS} days`),
        plain("."),
      ];
  return [...lead, ...bestDay];
}

/** The clock half an hour after "HH:MM". */
export function halfHourLater(start: string): string {
  const [hours = 0, minutes = 0] = start.split(":").map(Number);
  const total = (hours * 60 + minutes + 30) % (24 * 60);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export function cameInSentence(cameIn: CameIn | null): Part[] {
  if (!cameIn) return [plain("The times people came in couldn't be read just now.")];
  if (cameIn.people === 0) return [plain("Nobody is recorded coming in at this night.")];
  if (cameIn.people < MIN_FOR_PATTERN) {
    return [strong(people(cameIn.people)), plain(" came in: too few to say when.")];
  }
  let busiest = 0;
  cameIn.slots.forEach((slot, index) => {
    if (slot.people > (cameIn.slots[busiest]?.people ?? 0)) busiest = index;
  });
  const slot = cameIn.slots[busiest];
  if (!slot) return [strong(people(cameIn.people)), plain(" came in.")];
  const end = halfHourLater(slot.start);
  const inByEnd = cameIn.slots
    .slice(0, busiest + 1)
    .reduce((total, earlier) => total + earlier.people, 0);
  return [
    plain("The busiest half hour was "),
    strong(`${slot.start} to ${end}`),
    plain(", with "),
    strong(people(slot.people)),
    plain(". By "),
    strong(end),
    plain(", "),
    strong(percent(inByEnd, cameIn.people)),
    plain(" of everyone who came was in."),
  ];
}

export function repeatSentence(repeat: Repeat | null, title: string): Part[] {
  if (!repeat) return [plain("The buyers couldn't be read just now.")];
  if (repeat.kind === "first") {
    return [
      plain(
        `No earlier night has buyers to compare with: ${title} is the first one sold through the site. The answer appears with the next night.`,
      ),
    ];
  }
  const { buyers, repeated } = repeat;
  if (buyers === 0) return [plain(`${title} has no buyer yet.`)];
  if (buyers === 1) {
    return [
      plain(`The only buyer of ${title} `),
      strong(repeated === 1 ? "had also bought" : "had not bought"),
      plain(" for an earlier night."),
    ];
  }
  if (repeated === 0) {
    return [
      strong("None"),
      plain(" of the "),
      strong(`${buyers} buyers`),
      plain(` of ${title} had bought for an earlier night.`),
    ];
  }
  return [
    strong(String(repeated)),
    plain(" of the "),
    strong(`${buyers} buyers`),
    plain(` of ${title} had also bought for an earlier night.`),
  ];
}

export const NIGHT_HOW_TO_READ = {
  went: "People who came in are the tickets scanned at the door plus the people who paid at the door. A ticket never scanned is someone who paid online and did not come. Someone let in without a scan or a tap on the door page is not counted.",
  sale: "Sold counts tickets, so an order of three is three. Held are tickets in a checkout that is open right now: they come back on sale if it is not paid in time. Left online is what can still be bought on the site.",
  money:
    "This is what people paid, before Stripe and the card reader take their fees, so less than this reaches the bank. Refunded orders are left out. The door figures are the taps made on the door page: cash is what should have been in the box.",
  sold: "Each bar is one day and counts tickets, so an order of three is three. A dotted line marks the first day a ticket sold at the next price. A tall right side means people decide late: the early weeks say little about how full the night will be.",
  cameIn:
    "Each bar is the people let in during that half hour: tickets scanned plus people who paid at the door, at the time of the scan or the tap. The tallest bars are when the door needs the most hands.",
  repeat:
    "A buyer is one email among the night's paid orders, so two orders with the same email are one buyer. It counts who paid, not who came, and someone who bought with another email counts as new. Only the numbers are shown, never the emails.",
};
