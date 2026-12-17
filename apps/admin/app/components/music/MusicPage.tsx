import { useState } from "react";
import { SetsList } from "~/components/SetsList";
import { UploadSetForm } from "~/components/UploadSetForm";
import { type CountBar, CountBars } from "~/components/overview/CountBars";
import { type Granularity, GranularitySwitch } from "~/components/overview/GranularitySwitch";
import { PeriodBars } from "~/components/overview/PeriodBars";
import { Caption, QuestionBlock, Unavailable } from "~/components/overview/QuestionBlock";
import { RankBars } from "~/components/overview/RankBars";
import {
  LEAVING_CURVE_MIN_LISTENS,
  type Music,
  type SetCurve,
  TAP_PLACES,
  type TapPlaceCounts,
} from "~/data/music";
import type { RecentDeletedSet, SetWithPlayCount } from "~/data/sets-admin";
import {
  MUSIC_HOW_TO_READ,
  TAP_PLACE_LABELS,
  WEEKDAY_NAMES,
  countriesSentence,
  howMuchSentence,
  setsSentence,
  tapPlacesSentence,
  tapsTotal,
  whenSentence,
} from "~/utils/musicSentences";
import { fmtDay, fmtHours, plural } from "~/utils/overviewSentences";
import { halves } from "~/utils/period";
import { LeavingCurve } from "./LeavingCurve";
import { SetRows } from "./SetRows";

const LISTENS = ["listen", "listens"] as const;
const twoDigits = (hour: number) => String(hour).padStart(2, "0");

const toDayBars = (byWeekday: number[]): CountBar[] =>
  byWeekday.map((value, day) => {
    const name = WEEKDAY_NAMES[day] ?? "";
    return { name, axis: name.slice(0, 3), value };
  });

// Every sixth hour is labelled; the rest would not fit under 24 bars.
const toHourBars = (byHour: number[]): CountBar[] =>
  byHour.map((value, hour) => ({
    name: `${twoDigits(hour)}:00 to ${twoDigits(hour)}:59`,
    axis: hour % 6 === 0 ? twoDigits(hour) : "",
    value,
  }));

const hasPoints = (curve: SetCurve): curve is SetCurve & { points: number[] } =>
  curve.points !== null;

function LeavingCurves({ curves }: { curves: SetCurve[] | null }) {
  if (!curves) return <Unavailable>The leaving curves couldn't be read just now.</Unavailable>;
  const drawn = curves.filter(hasPoints);
  const waiting = curves.filter((curve) => !hasPoints(curve) && curve.listens > 0);
  return (
    <>
      {drawn.length === 0 && (
        <Unavailable>
          Where a listen ends is stored since 15 Dec. A set's chart appears here once{" "}
          {LEAVING_CURVE_MIN_LISTENS} of its listens are counted.
        </Unavailable>
      )}
      {drawn.length > 0 && (
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          {drawn.map((curve) => (
            <LeavingCurve key={curve.setId} curve={curve} />
          ))}
        </div>
      )}
      {waiting.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm text-grey/70">
          {waiting.map((curve) => (
            <li key={curve.setId}>
              {curve.name}: {curve.listens} of {LEAVING_CURVE_MIN_LISTENS} listens so far
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// One kind of tap by place, the place with the most taps first; places with
// the same count keep the order card, set page, player.
function TapPlaceList({ kind, counts }: { kind: string; counts: TapPlaceCounts }) {
  const total = tapsTotal(counts);
  const rows = TAP_PLACES.map((place) => ({
    label: TAP_PLACE_LABELS[place],
    value: counts[place],
    shown: String(counts[place]),
  })).sort((a, b) => b.value - a.value);
  return (
    <div className="min-w-0">
      <Caption>
        {kind} · {total} {plural(total, "tap", "taps")} · last 4 weeks and this week
      </Caption>
      <RankBars label={`${kind} by place`} rows={rows} />
    </div>
  );
}

function Questions({ music }: { music: Music }) {
  const [granularity, setGranularity] = useState<Granularity>("weeks");
  const { period, listening } = music;
  const each = granularity === "weeks" ? "each week" : "each day";
  const [, lastFour] = listening ? halves(listening.dailySeconds) : [[], []];
  const times = music.listeningTimes;
  const dayBars = times ? toDayBars(times.byWeekday) : [];
  const hourBars = times ? toHourBars(times.byHour) : [];
  const countriesTotal = music.countries?.reduce((total, row) => total + row.seconds, 0) ?? 0;
  const { tapPlaces } = music;
  const placedTaps = tapPlaces ? tapsTotal(tapPlaces.shares) + tapsTotal(tapPlaces.saves) : 0;

  return (
    <>
      <div className="flex w-full items-center justify-between gap-3">
        <p className="text-xs text-grey/70">
          last 4 weeks against the 4 before · {fmtDay(period.startDay)} to {fmtDay(period.endDay)}
        </p>
        <GranularitySwitch value={granularity} onChange={setGranularity} />
      </div>

      <QuestionBlock
        question="How much is listened?"
        answer={howMuchSentence(
          listening && {
            seconds: lastFour.reduce((total, seconds) => total + seconds, 0),
            listens: listening.listensLast,
            savedShare: music.savedShare,
          },
        )}
        howToRead={`${MUSIC_HOW_TO_READ.howMuch} ${MUSIC_HOW_TO_READ.countedBetter}`}
      >
        {listening && (
          <div className="mt-4 min-w-0">
            <Caption>Hours listened {each}</Caption>
            <PeriodBars
              label={`Hours listened ${each}`}
              daily={listening.dailySeconds.map((seconds) => seconds / 3600)}
              days={period.days}
              granularity={granularity}
              describe={(hours) => fmtHours(hours * 3600)}
              milestones={music.milestones}
            />
          </div>
        )}
      </QuestionBlock>

      <QuestionBlock
        question="Which set is liked most?"
        answer={setsSentence(music.setRows)}
        howToRead={MUSIC_HOW_TO_READ.sets}
      >
        {music.setRows && music.setRows.length > 0 && (
          <div className="mt-4">
            <Caption>Every set · last 4 weeks</Caption>
            <SetRows rows={music.setRows} />
          </div>
        )}
      </QuestionBlock>

      <QuestionBlock
        question="Where is it listened from?"
        answer={countriesSentence(music.countries)}
        howToRead={MUSIC_HOW_TO_READ.countries}
      >
        {music.countries && countriesTotal > 0 && (
          <div className="mt-3 max-w-xl">
            <Caption>Share of the time listened · last 4 weeks</Caption>
            <RankBars
              rows={music.countries.map((country) => ({
                label: country.label,
                value: country.seconds,
                shown: `${Math.round((country.seconds / countriesTotal) * 100)}%`,
              }))}
            />
          </div>
        )}
      </QuestionBlock>

      <QuestionBlock
        question="Where do people share and save from?"
        answer={tapPlacesSentence(tapPlaces)}
        howToRead={MUSIC_HOW_TO_READ.tapPlaces}
      >
        {tapPlaces && placedTaps === 0 && (
          <Unavailable>
            The place of a tap is stored since 16 Dec. The bars appear here with the first share or
            save.
          </Unavailable>
        )}
        {tapPlaces && placedTaps > 0 && (
          <div className="mt-4 grid min-w-0 gap-6 md:grid-cols-2">
            <TapPlaceList kind="Shares" counts={tapPlaces.shares} />
            <TapPlaceList kind="Saves" counts={tapPlaces.saves} />
          </div>
        )}
      </QuestionBlock>

      <QuestionBlock
        question="When do people listen?"
        answer={whenSentence(music.listeningTimes)}
        howToRead={MUSIC_HOW_TO_READ.when}
      >
        {times && times.listens > 0 && (
          <div className="mt-4 grid min-w-0 gap-6 lg:grid-cols-[1fr_2fr]">
            <div className="min-w-0">
              <Caption>By day of the week · Glasgow time · last 8 weeks</Caption>
              <CountBars label="Listens by day of the week" bars={dayBars} unit={LISTENS} />
            </div>
            <div className="min-w-0">
              <Caption>By hour of the day · Glasgow time · last 8 weeks</Caption>
              <CountBars label="Listens by hour of the day" bars={hourBars} unit={LISTENS} />
            </div>
          </div>
        )}
      </QuestionBlock>

      <QuestionBlock
        question="At which minute do people leave a set?"
        howToRead={`${MUSIC_HOW_TO_READ.leaving} ${MUSIC_HOW_TO_READ.countedBetter}`}
      >
        <LeavingCurves curves={music.curves} />
      </QuestionBlock>
    </>
  );
}

interface MusicPageProps {
  /** The questions' data; null where it couldn't be read at all. */
  music: Music | null;
  sets: SetWithPlayCount[];
  recentDeletions: RecentDeletedSet[];
  onChanged: () => void;
}

// The Music section: the questions about listening, then the tools to manage
// the sets. The list and the form never depend on the questions' data, so a
// failed read above leaves uploading and editing as they are.
export function MusicPage({ music, sets, recentDeletions, onChanged }: MusicPageProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-3 p-4 sm:p-6">
      <div className="space-y-3 font-sans">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl font-semibold">Music</h1>
          {music?.isSampleData && (
            <span className="border border-gold px-2 py-0.5 font-mono text-xs text-gold">
              sample data
            </span>
          )}
          <a href="#upload" className="ml-auto text-sm text-gold">
            upload a set
          </a>
        </div>
        {music ? (
          <Questions music={music} />
        ) : (
          <Unavailable>The listening numbers couldn't be read from this environment.</Unavailable>
        )}
      </div>

      <div className="space-y-6 pt-6">
        <SetsList sets={sets} recentDeletions={recentDeletions} onChanged={onChanged} />
        <section id="upload" className="scroll-mt-4">
          <UploadSetForm onCreated={onChanged} />
        </section>
      </div>
    </div>
  );
}
