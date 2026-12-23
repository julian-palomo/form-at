import { events } from "@form-at/data/events";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { Live } from "~/data/live";
import type { Overview, VisitSources } from "~/data/overview";
import {
  HOW_TO_READ,
  busiestWeek,
  countChange,
  fmtDay,
  fmtHours,
  likesSentence,
  musicSentence,
  nightSentence,
  percentChange,
  visitsSentence,
} from "~/utils/overviewSentences";
import { halves, sumIfComplete, sumRead, toWeeks } from "~/utils/period";
import { sourcesLine } from "~/utils/visitSources";
import { type Granularity, GranularitySwitch } from "./GranularitySwitch";
import { GrowthTiles, type Tile } from "./GrowthTiles";
import { LiveBlock } from "./LiveBlock";
import { PeriodBars } from "./PeriodBars";
import { Caption, HowToRead, QuestionBlock, Unavailable } from "./QuestionBlock";
import { RankBars } from "./RankBars";

const WEEKS_PER_HALF = 4;

// Says which stretch of time the list of sources covers.
function sourcesCaption(visitSources: VisitSources | null): string {
  const title = "Where they come from";
  if (!visitSources?.sinceDay) return title;
  const since = `since ${fmtDay(visitSources.sinceDay)}`;
  if (visitSources.kind === "whole") return `${title} · last 4 weeks`;
  if (visitSources.kind === "since") return `${title} · ${since}`;
  return `${title} · so far, ${since} · not a whole week yet`;
}
const perWeek = (total: number | null) => (total === null ? null : total / WEEKS_PER_HALF);
const whole = (value: number | null) => (value === null ? null : String(Math.round(value)));
const hoursShort = (seconds: number | null) =>
  seconds === null ? null : `${(seconds / 3600).toFixed(1)} h`;
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** The last four weeks and the four before of a daily series, each null unless fully read. */
function halfTotals(daily: (number | null)[] | null): [number | null, number | null] {
  if (!daily) return [null, null];
  const [before, last] = halves(daily);
  return [sumIfComplete(before), sumIfComplete(last)];
}

function growthTiles(overview: Overview): Tile[] {
  const [visitsBefore, visitsLast] = halfTotals(overview.visits);
  const [opensBefore, opensLast] = halfTotals(overview.appOpens);
  const [secondsBefore, secondsLast] = halfTotals(overview.listening?.dailySeconds ?? null);
  const today = overview.push?.today ?? null;
  const earlier = overview.push?.earlier ?? null;
  return [
    {
      label: "Visits to the site",
      value: whole(perWeek(visitsLast)),
      per: "a week",
      change: percentChange(visitsLast, visitsBefore),
      earlier: whole(perWeek(visitsBefore)),
    },
    {
      label: "Opens of the installed app",
      value: whole(perWeek(opensLast)),
      per: "a week",
      change: percentChange(opensLast, opensBefore),
      earlier: whole(perWeek(opensBefore)),
    },
    {
      label: "Devices that get our push",
      value: whole(today),
      per: "today",
      change: countChange(today, earlier),
      earlier: whole(earlier),
    },
    {
      label: "Music listened",
      value: hoursShort(perWeek(secondsLast)),
      per: "a week",
      change: percentChange(secondsLast, secondsBefore),
      earlier: hoursShort(perWeek(secondsBefore)),
    },
  ];
}

// The Overview: the collective's questions, each answered with a sentence, a
// chart and a note on how to read it. First, a block for today and this week so
// far, which keeps itself up to date. The period of the rest is fixed (the last four
// whole weeks against the four before); the switch only changes whether the
// charts draw weeks or days.
export function OverviewPage({ overview, live }: { overview: Overview | null; live: Live | null }) {
  const [granularity, setGranularity] = useState<Granularity>("weeks");

  if (!overview) {
    return (
      <div className="mx-auto max-w-5xl p-4 font-sans sm:p-6">
        <h1 className="text-2xl font-semibold">Overview</h1>
        <p className="mt-3 text-sm text-grey">
          No data available: the analytics database isn't reachable from this environment.
        </p>
      </div>
    );
  }

  const { period, listening, visits, milestones } = overview;
  const each = granularity === "weeks" ? "each week" : "each day";

  const [secondsBefore, secondsLast] = halfTotals(listening?.dailySeconds ?? null);
  const music =
    listening && secondsLast !== null && secondsBefore !== null
      ? {
          secondsLast,
          secondsBefore,
          countedSecondsLast: listening.countedSecondsLast,
          listensLast: listening.listensLast,
        }
      : null;

  const [, visitsLastHalf] = visits ? halves(visits) : [[], []];
  const [visitsBefore] = halfTotals(visits);
  const missingDays = visits ? visits.filter((day) => day === null).length : 0;
  const visitsAnswer = visits && {
    last: sumRead(visitsLastHalf),
    before: visitsBefore,
    missingDays,
    busiest: busiestWeek(toWeeks(visits), period, events),
  };

  // The day listens started to be counted more completely. While the period
  // holds it, the note says a rise across it is partly the counting.
  const holdsCountingChange = milestones.some(
    (milestone) =>
      milestone.kind === "launch" &&
      milestone.date >= period.startDay &&
      milestone.date <= period.endDay &&
      milestone.label.startsWith("listens counted"),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-3 p-4 font-sans sm:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-semibold">Overview</h1>
        {overview.isSampleData && (
          <span className="border border-gold px-2 py-0.5 font-mono text-xs text-gold">
            sample data
          </span>
        )}
        <div className="flex w-full items-center justify-between gap-3 sm:ml-auto sm:w-auto">
          <p className="text-xs text-grey/70">
            charts: last 4 weeks against the 4 before · {fmtDay(period.startDay)} to{" "}
            {fmtDay(period.endDay)}
          </p>
          <GranularitySwitch value={granularity} onChange={setGranularity} />
        </div>
      </div>

      <LiveBlock initial={live} />

      <section className="space-y-3">
        <h2 className="pt-2 text-xs font-semibold uppercase tracking-widest text-grey/70">
          Are we growing?
        </h2>
        <GrowthTiles tiles={growthTiles(overview)} />
        <HowToRead>{HOW_TO_READ.growing}</HowToRead>
      </section>

      <QuestionBlock
        question="Is the music being listened to?"
        answer={musicSentence(music)}
        howToRead={
          holdsCountingChange
            ? `${HOW_TO_READ.music} ${HOW_TO_READ.listensCountedBetter}`
            : HOW_TO_READ.music
        }
      >
        <div className="mt-4 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          {listening && (
            <div className="min-w-0">
              <Caption>Hours listened {each}</Caption>
              <PeriodBars
                label={`Hours listened ${each}`}
                daily={listening.dailySeconds.map((seconds) => seconds / 3600)}
                days={period.days}
                granularity={granularity}
                describe={(hours) => fmtHours(hours * 3600)}
                milestones={milestones}
              />
            </div>
          )}
          <div className="min-w-0">
            <Caption>Most listened sets · hours, last 4 weeks</Caption>
            {overview.topSets === null && <Unavailable>The sets couldn't be read.</Unavailable>}
            {overview.topSets?.length === 0 && (
              <Unavailable>No set was listened to in the last 4 weeks.</Unavailable>
            )}
            {overview.topSets && overview.topSets.length > 0 && (
              <RankBars
                rows={overview.topSets.map((set) => ({
                  label: `${set.artist} · ${set.title}`,
                  value: set.seconds,
                  shown: `${(set.seconds / 3600).toFixed(1)} h`,
                }))}
              />
            )}
          </div>
        </div>
        <Link to="/sets" className="mt-3 inline-block text-sm text-gold">
          More in Music →
        </Link>
      </QuestionBlock>

      <QuestionBlock
        question="Are people coming?"
        answer={visitsSentence(visitsAnswer)}
        howToRead={`${HOW_TO_READ.visits} ${HOW_TO_READ.sources}`}
      >
        <div className="mt-4 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          {visits && (
            <div className="min-w-0">
              <Caption>Visits {each} · robots left out</Caption>
              <PeriodBars
                label={`Visits ${each}`}
                daily={visits}
                days={period.days}
                granularity={granularity}
                describe={(count) => plural(Math.round(count), "visit", "visits")}
                milestones={milestones}
              />
            </div>
          )}
          <div className="min-w-0">
            <Caption>{sourcesCaption(overview.visitSources)}</Caption>
            {overview.visitSources && overview.visitSources.sources.length > 0 && (
              <RankBars
                label="where arrivals come from"
                rows={overview.visitSources.sources.map((source) => ({
                  label: source.label,
                  value: source.count,
                  shown: String(source.count),
                }))}
              />
            )}
            <p data-testid="sources-line" className="mt-3 text-sm text-grey">
              {sourcesLine(overview.visitSources).map((part, index) =>
                part.strong ? (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one sentence never reorder
                  <strong key={index} className="font-bold text-white">
                    {part.text}
                  </strong>
                ) : (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one sentence never reorder
                  <span key={index}>{part.text}</span>
                ),
              )}
            </p>
          </div>
        </div>
      </QuestionBlock>

      <QuestionBlock
        question="What do people like most?"
        answer={likesSentence({
          homeTaps: overview.homeTaps,
          mostSavedSet: overview.mostSavedSet,
        })}
        howToRead={HOW_TO_READ.likes}
      >
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div className="min-w-0">
            <Caption>Taps on the home page · last 4 weeks</Caption>
            {overview.homeTaps ? (
              <RankBars
                rows={overview.homeTaps.map((tap) => ({
                  label: tap.label,
                  value: tap.count,
                  shown: String(tap.count),
                }))}
              />
            ) : (
              <Unavailable>The taps couldn't be read.</Unavailable>
            )}
          </div>
          <div className="min-w-0">
            <Caption>What they do with sets · last 4 weeks</Caption>
            {overview.setActions ? (
              <RankBars
                rows={overview.setActions.counts.map((action) => ({
                  label: action.label,
                  value: action.count,
                  shown: String(action.count),
                }))}
              />
            ) : (
              <Unavailable>What people do with sets couldn't be read.</Unavailable>
            )}
          </div>
        </div>
      </QuestionBlock>

      {overview.lastNight !== undefined && (
        <QuestionBlock
          question="How did the last night go?"
          answer={nightSentence(overview.lastNight)}
          howToRead={HOW_TO_READ.night}
        >
          <Link to="/tickets" className="mt-3 inline-block text-sm text-gold">
            More in Nights →
          </Link>
        </QuestionBlock>
      )}
    </div>
  );
}
