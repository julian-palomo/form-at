import { useState } from "react";
import { type Granularity, GranularitySwitch } from "~/components/overview/GranularitySwitch";
import { PeriodBars } from "~/components/overview/PeriodBars";
import { Caption, QuestionBlock, Unavailable } from "~/components/overview/QuestionBlock";
import { RankBars } from "~/components/overview/RankBars";
import type { People, VisitsRead } from "~/data/people";
import { fmtDay, plural } from "~/utils/overviewSentences";
import {
  PEOPLE_HOW_TO_READ,
  comeBackSentence,
  installSentence,
  pushAskSentence,
} from "~/utils/peopleSentences";

const DAYS_IN_LAST_FOUR_WEEKS = 28;
const count = (label: string, value: number) => ({ label, value, shown: String(value) });

// The visits row stays when the visits were not read, as words and no bar:
// the other rows of the block do not depend on it.
function visitsRow(visits: VisitsRead | null) {
  if (!visits || visits.visits === null) {
    return { label: "Visits to the site", value: null, shown: "not read" };
  }
  const isPartial = visits.daysRead < DAYS_IN_LAST_FOUR_WEEKS;
  const label = isPartial
    ? `Visits to the site, ${visits.daysRead} of ${DAYS_IN_LAST_FOUR_WEEKS} days read`
    : "Visits to the site";
  return count(label, visits.visits);
}

function Questions({ people }: { people: People }) {
  const [granularity, setGranularity] = useState<Granularity>("weeks");
  const { period, installSteps, pushAsks, appOpens } = people;
  const each = granularity === "weeks" ? "each week" : "each day";
  const opensLabel = `App opens ${each}`;

  return (
    <>
      <div className="flex w-full items-center justify-between gap-3">
        <p className="text-xs text-grey/70">
          last 4 weeks against the 4 before · {fmtDay(period.startDay)} to {fmtDay(period.endDay)}
        </p>
        <GranularitySwitch value={granularity} onChange={setGranularity} />
      </div>

      <QuestionBlock
        question="Is the app being installed?"
        answer={installSentence(installSteps)}
        howToRead={PEOPLE_HOW_TO_READ.install}
      >
        {installSteps && (
          <div className="mt-3 max-w-xl">
            <Caption>Times in the last 4 weeks</Caption>
            <RankBars
              label="Installing the app, last 4 weeks"
              rows={[
                visitsRow(people.visits),
                count("Installing was offered", installSteps.offered),
                count("Closed with not now", installSteps.notNow),
                count("Installed", installSteps.installed),
              ]}
            />
          </div>
        )}
      </QuestionBlock>

      <QuestionBlock
        question="Do people who install turn on push?"
        answer={pushAskSentence(pushAsks, people.pushDevices)}
        howToRead={PEOPLE_HOW_TO_READ.push}
      >
        {pushAsks && (
          <div className="mt-3 max-w-xl">
            <Caption>Times in the last 4 weeks</Caption>
            <RankBars
              label="Our question about push, last 4 weeks"
              rows={[
                count("Times we asked", pushAsks.asked),
                count("Said yes", pushAsks.yes),
                count("Said not now", pushAsks.notNow),
              ]}
            />
          </div>
        )}
      </QuestionBlock>

      <QuestionBlock
        question="Do they come back?"
        answer={comeBackSentence(appOpens)}
        howToRead={PEOPLE_HOW_TO_READ.comeBack}
      >
        {appOpens && (
          <div className="mt-4 min-w-0">
            <Caption>{opensLabel}</Caption>
            <PeriodBars
              label={opensLabel}
              daily={appOpens}
              days={period.days}
              granularity={granularity}
              describe={(opens) => `${opens} ${plural(opens, "open", "opens")}`}
              milestones={people.milestones}
            />
          </div>
        )}
      </QuestionBlock>
    </>
  );
}

interface PeoplePageProps {
  /** The questions' data; null where it couldn't be read at all. */
  people: People | null;
  /** The earlier charts, rendered only while their fold is open. */
  children: React.ReactNode;
}

// The People section: three questions about installing, push and coming
// back, then the earlier usage, growth and sets charts behind a fold. The
// fold never depends on the questions' data.
export function PeoplePage({ people, children }: PeoplePageProps) {
  const [isEarlierOpen, setIsEarlierOpen] = useState(false);
  return (
    <div className="mx-auto max-w-5xl space-y-3 p-4 sm:p-6">
      <div className="space-y-3 font-sans">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl font-semibold">People</h1>
          {people?.isSampleData && (
            <span className="border border-gold px-2 py-0.5 font-mono text-xs text-gold">
              sample data
            </span>
          )}
        </div>
        {people ? (
          <Questions people={people} />
        ) : (
          <Unavailable>The People numbers couldn't be read from this environment.</Unavailable>
        )}

        <section className="rounded-card border border-grey/10 bg-white/[0.03] p-4 text-center sm:p-5">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-gold">
            Earlier charts
          </h2>
          <p className="mt-2 text-sm text-grey/70">
            The usage, growth and sets charts this page had before, as they were.
          </p>
          <button
            type="button"
            aria-expanded={isEarlierOpen}
            onClick={() => setIsEarlierOpen(!isEarlierOpen)}
            className="mt-3 rounded-card border border-grey/20 px-4 py-2.5 text-sm text-gold hover:text-white"
          >
            {isEarlierOpen ? "Hide the earlier charts" : "Show the earlier charts"}
          </button>
        </section>
      </div>

      {isEarlierOpen && children}
    </div>
  );
}
