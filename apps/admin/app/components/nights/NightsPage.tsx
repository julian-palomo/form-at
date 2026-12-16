import { useState } from "react";
import { OrdersList } from "~/components/OrdersList";
import { type CountBar, CountBars } from "~/components/overview/CountBars";
import { Caption, QuestionBlock, Unavailable } from "~/components/overview/QuestionBlock";
import { RankBars } from "~/components/overview/RankBars";
import type { NightMoney } from "~/data/nights";
import type { LastNight } from "~/data/overview";
import type { SalesPageData, SalesTier } from "~/data/sales";
import {
  NIGHT_HOW_TO_READ,
  cameInSentence,
  fmtMoney,
  fmtWeekday,
  halfHourLater,
  moneySentence,
  repeatSentence,
  saleSentence,
  soldSentence,
  wentSentence,
} from "~/utils/nightSentences";
import type { CameIn, SoldDays } from "~/utils/nightTimes";
import type { Night } from "~/utils/nights";
import { fmtDay, plural } from "~/utils/overviewSentences";
import { salesTotals } from "~/utils/salesTotals";
import { NightPicker } from "./NightPicker";

const TICKETS = ["ticket", "tickets"] as const;
const PEOPLE = ["person", "people"] as const;
/** A day's label goes under the first bar of each week of the sale. */
const DAYS_PER_AXIS_LABEL = 7;
/** The most labels a row of half hours has room for at 375px. */
const MAX_HALF_HOUR_LABELS = 6;

const count = (label: string, value: number) => ({ label, value, shown: String(value) });

function wentRows(went: LastNight) {
  const atDoor = went.door ? went.door.cash + went.door.card : null;
  return [
    count("Tickets sold online", went.paid),
    count("Came in with a ticket", went.checkedIn),
    // No door numbers is words, never a zero.
    atDoor === null
      ? { label: "Paid at the door", value: null, shown: "not read" }
      : count("Paid at the door", atDoor),
    count("Tickets never scanned", went.paid - went.checkedIn),
  ];
}

const tierRows = (tiers: SalesTier[]) =>
  tiers.map((tier) => ({
    label: tier.held > 0 ? `${tier.name} · ${tier.held} held` : tier.name,
    value: tier.paid,
    shown: `${tier.paid} of ${tier.cap}`,
  }));

function moneyRows(money: NightMoney) {
  const row = (label: string, people: number, pence: number) => ({
    label,
    value: pence,
    shown: `${people} · ${fmtMoney(pence)}`,
  });
  const online = money.tiers.map((tier) =>
    row(`Online · ${tier.name} ${fmtMoney(tier.pricePence)}`, tier.tickets, tier.pence),
  );
  if (!money.door) return [...online, { label: "At the door", value: null, shown: "not read" }];
  const { cash, card } = money.door;
  return [
    ...online,
    row("Door · cash", cash.people, cash.pence),
    row("Door · card", card.people, card.pence),
  ];
}

const soldBars = (sold: SoldDays): CountBar[] =>
  sold.days.map((day, index) => ({
    name: fmtWeekday(day.day),
    axis: index % DAYS_PER_AXIS_LABEL === 0 ? fmtDay(day.day) : "",
    value: day.tickets,
  }));

function cameInBars(cameIn: CameIn): CountBar[] {
  const every = Math.ceil(cameIn.slots.length / MAX_HALF_HOUR_LABELS);
  return cameIn.slots.map((slot, index) => ({
    name: `${slot.start} to ${halfHourLater(slot.start)}`,
    axis: index % every === 0 ? slot.start : "",
    value: slot.people,
  }));
}

function Questions({ data, night }: { data: SalesPageData; night: Night }) {
  const { went, tiers, money, soldDays, cameIn, repeat } = data;
  const totals = salesTotals(tiers, null);
  const held = tiers ? tiers.reduce((total, tier) => total + tier.held, 0) : 0;
  const sale =
    totals.sold === null || totals.left === null
      ? null
      : { title: night.title, sold: totals.sold, left: totals.left, held };

  return (
    <>
      {night.isPast ? (
        <QuestionBlock
          question="How did the night go?"
          answer={wentSentence(went && { ...went, title: night.title })}
          howToRead={NIGHT_HOW_TO_READ.went}
        >
          {went && (
            <div className="mt-3 max-w-xl">
              <RankBars label={`People at ${night.title}`} rows={wentRows(went)} />
            </div>
          )}
        </QuestionBlock>
      ) : (
        <QuestionBlock
          question="How is the sale going?"
          answer={saleSentence(sale)}
          howToRead={NIGHT_HOW_TO_READ.sale}
        >
          {tiers && (
            <div className="mt-3 max-w-xl">
              <Caption>Tickets sold at each price, against how many it has</Caption>
              <RankBars label="Tickets sold at each price" rows={tierRows(tiers)} hasWideValues />
            </div>
          )}
        </QuestionBlock>
      )}

      <QuestionBlock
        question="How much money came in?"
        answer={moneySentence(money)}
        howToRead={NIGHT_HOW_TO_READ.money}
      >
        {money && (
          <div className="mt-3 max-w-xl">
            <Caption>People and money at each price</Caption>
            <RankBars
              label="People and money at each price"
              rows={moneyRows(money)}
              hasWideValues
            />
          </div>
        )}
      </QuestionBlock>

      <QuestionBlock
        question="When were the tickets bought?"
        answer={soldSentence(soldDays, night.isPast)}
        howToRead={NIGHT_HOW_TO_READ.sold}
      >
        {/* One day alone is one bar as wide as the chart: the sentence says it all. */}
        {soldDays && soldDays.days.length > 1 && (
          <div className="mt-4 min-w-0">
            <Caption>
              Tickets paid for each day, from the first sale to{" "}
              {night.isPast ? "the night" : "today"}
            </Caption>
            <CountBars
              label="Tickets paid for each day"
              bars={soldBars(soldDays)}
              unit={TICKETS}
              marks={soldDays.marks}
            />
          </div>
        )}
      </QuestionBlock>

      {night.isPast && (
        <QuestionBlock
          question="When did people arrive?"
          answer={cameInSentence(cameIn)}
          howToRead={NIGHT_HOW_TO_READ.cameIn}
        >
          {cameIn && cameIn.people > 0 && (
            <div className="mt-4 min-w-0">
              <Caption>People let in each half hour · scans and door sales together</Caption>
              <CountBars
                label="People let in each half hour"
                bars={cameInBars(cameIn)}
                unit={PEOPLE}
              />
            </div>
          )}
        </QuestionBlock>
      )}

      <QuestionBlock
        question="Do people repeat between nights?"
        answer={repeatSentence(repeat, night.title)}
        howToRead={NIGHT_HOW_TO_READ.repeat}
      />
    </>
  );
}

// The Nights section: a night picker, the questions about the chosen night,
// then its orders behind a fold. The fold only keeps the orders off the
// screen: the loader sends them, names and emails included, either way, so
// who may load this page is decided in data/sales.ts, never here.
export function NightsPage({ data }: { data: SalesPageData }) {
  const [areOrdersOpen, setAreOrdersOpen] = useState(false);
  const { night, orders } = data;
  return (
    <div className="mx-auto max-w-5xl space-y-3 p-4 font-sans sm:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-semibold">Nights</h1>
        {data.isSampleData && (
          <span className="border border-gold px-2 py-0.5 font-mono text-xs text-gold">
            sample data
          </span>
        )}
      </div>
      {night ? (
        <>
          <NightPicker nights={data.nights} chosen={night} />
          <Questions data={data} night={night} />
          <section className="rounded-card border border-grey/10 bg-white/[0.03] p-4 text-center sm:p-5">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-gold">Orders</h2>
            {orders ? (
              <>
                <p className="mt-2 text-sm text-grey/70">
                  Every order of {night.title}, with the buyer's name and email.
                </p>
                <button
                  type="button"
                  aria-expanded={areOrdersOpen}
                  onClick={() => setAreOrdersOpen(!areOrdersOpen)}
                  className="mt-3 rounded-card border border-grey/20 px-4 py-2.5 text-sm text-gold hover:text-white"
                >
                  {areOrdersOpen
                    ? "Hide the orders"
                    : `Show the ${orders.length} ${plural(orders.length, "order", "orders")}`}
                </button>
              </>
            ) : (
              <Unavailable>The orders couldn't be read just now.</Unavailable>
            )}
          </section>
          {orders && areOrdersOpen && (
            <div className="font-mono">
              <OrdersList orders={orders} now={data.now} />
            </div>
          )}
        </>
      ) : (
        <Unavailable>The nights couldn't be read from this environment.</Unavailable>
      )}
    </div>
  );
}
