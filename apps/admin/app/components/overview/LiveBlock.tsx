import { cn } from "@form-at/ui";
import { useEffect, useState } from "react";
import { type Live, type SoFar, fetchLive, keepLastRead } from "~/data/live";
import { fmtAgo, fmtListened, liveSentence } from "~/utils/liveSentence";
import { useRefresh } from "~/utils/useRefresh";
import { Answer, Caption, HowToRead, Unavailable } from "./QuestionBlock";
import { RankBars } from "./RankBars";

const REFRESH_MS = 30_000;

/** This device's time, moving every second; null until the page has loaded. */
function useClock(): number | null {
  const [time, setTime] = useState<number | null>(null);
  useEffect(() => {
    setTime(Date.now());
    const timer = setInterval(() => setTime(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return time;
}

function SoFarTile({
  label,
  value,
  format = String,
}: {
  label: string;
  value: SoFar | null;
  format?: (value: number) => string;
}) {
  return (
    <div className="min-w-0 rounded-card border border-grey/10 bg-black/40 p-3">
      <p className="text-xs text-grey/70">{label}</p>
      <p className="mt-1 font-mono text-2xl font-bold leading-tight">
        {value ? format(value.today) : "—"}
      </p>
      <p className="text-xs text-grey/50">today</p>
      <p className="mt-2 text-xs text-grey/70">
        <span className="font-mono text-white">{value ? format(value.week) : "—"}</span> since
        Monday
      </p>
    </div>
  );
}

// The Overview's first block: today and this week so far, kept up to date
// while the page is open. Not a live region: a screen reader would read it
// out every 30 seconds.
export function LiveBlock({ initial }: { initial: Live | null }) {
  const { data, hasFailed, answeredAt, completeAt } = useRefresh({
    read: fetchLive,
    initial,
    everyMs: REFRESH_MS,
    merge: keepLastRead,
  });
  const clock = useClock();
  const since = (moment: number | null) =>
    clock === null || moment === null ? null : Math.max(0, clock - moment);
  const sinceComplete = since(completeAt);
  const readAgo = sinceComplete === null ? "" : ` · read ${fmtAgo(sinceComplete)}`;

  return (
    <section className="rounded-card border border-gold/40 bg-white/[0.03] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-gold">
          What is happening now?
        </h2>
        <p className="flex items-center gap-2 text-xs text-grey/70">
          <span
            className={cn("size-2 rounded-full", hasFailed ? "bg-grey/40" : "bg-emerald-400")}
          />
          {hasFailed ? "couldn't update" : "live"}
          {readAgo}
        </p>
      </div>
      {data ? (
        <>
          {/* The server's clock moved on by the time passed here since its answer. */}
          <Answer parts={liveSentence(data.now, data.readAt + (since(answeredAt) ?? 0))} />
          <div className="mt-4 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
              <SoFarTile label="Listens" value={data.listening?.listens ?? null} />
              <SoFarTile
                label="Time listened"
                value={data.listening?.seconds ?? null}
                format={fmtListened}
              />
              <SoFarTile label="Arrivals" value={data.arrivals} />
              <SoFarTile label="Opens of the app" value={data.appOpens} />
            </div>
            <div className="min-w-0">
              <Caption>Sets listened to today · minutes</Caption>
              {data.setsToday === null && <Unavailable>The sets couldn't be read.</Unavailable>}
              {data.setsToday?.length === 0 && (
                <Unavailable>No set has been listened to today.</Unavailable>
              )}
              {data.setsToday && data.setsToday.length > 0 && (
                <RankBars
                  rows={data.setsToday.map((set) => ({
                    key: set.setId,
                    label: set.name,
                    value: set.seconds,
                    shown: `${Math.round(set.seconds / 60)} min`,
                  }))}
                />
              )}
            </div>
          </div>
          {data.intakeProblems === null && (
            <Unavailable>Whether storing went wrong couldn't be read.</Unavailable>
          )}
          {data.intakeProblems !== null && data.intakeProblems > 0 && (
            <p className="mt-3 rounded-card border border-gold/40 px-3 py-3 text-sm text-white">
              Storing what the site was sent went wrong{" "}
              {data.intakeProblems === 1 ? "once" : `${data.intakeProblems} times`} in the last 7
              days. It may have been stored on a later try.
            </p>
          )}
        </>
      ) : (
        <Unavailable>Today's numbers couldn't be read.</Unavailable>
      )}
      <HowToRead>
        This block updates by itself every 30 seconds while the page is open. A new listen takes
        about two minutes to show, and leaves "going on" about three minutes after it stops. Days
        start at midnight UTC, 1 am in Glasgow in summer. The charts below count whole weeks only,
        so this week is not in them yet.
      </HowToRead>
    </section>
  );
}
