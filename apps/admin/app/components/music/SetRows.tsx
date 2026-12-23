import type { SetRow } from "~/data/music";

const hours = (seconds: number) => `${(seconds / 3600).toFixed(1)} h`;

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex flex-col gap-0.5 sm:block sm:text-right">
      <span className="text-[11px] text-grey/50 sm:sr-only">{label}</span>
      <span className="font-mono text-sm text-white">{children}</span>
    </span>
  );
}

const COLUMNS = "sm:grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_9rem_4rem]";

// One row per set: hours, listens, how far an average listen gets, and saves.
// A grid of columns from `sm` up; below it each set is a card with its
// figures labelled, so nothing scrolls sideways on a phone.
export function SetRows({ rows }: { rows: SetRow[] }) {
  return (
    <div className="mt-3">
      <div
        aria-hidden="true"
        className={`hidden gap-3 px-3 pb-1 text-right text-[11px] text-grey/50 sm:grid ${COLUMNS}`}
      >
        <span className="text-left">Set</span>
        <span>Hours</span>
        <span>Listens</span>
        <span className="text-left">How far a listen gets</span>
        <span>Saved</span>
      </div>
      <ul aria-label="sets" className="space-y-2 sm:space-y-0">
        {rows.map((row) => (
          <li
            key={row.setId}
            className={`grid grid-cols-3 items-center gap-x-3 gap-y-2 rounded-card border border-grey/10 px-3 py-2.5 sm:rounded-none sm:border-x-0 sm:border-b-0 ${COLUMNS}`}
          >
            <span className="col-span-3 text-sm text-white sm:col-span-1">{row.name}</span>
            {row.listens === 0 ? (
              <span className="col-span-3 text-sm text-grey/50 sm:col-span-3">
                {row.seconds === 0
                  ? "not listened to in the last 4 weeks"
                  : "no listen reached 20 seconds in the last 4 weeks"}
              </span>
            ) : (
              <>
                <Stat label="Hours">{hours(row.seconds)}</Stat>
                <Stat label="Listens">{row.listens}</Stat>
                <span className="order-last col-span-3 flex items-center gap-2 sm:order-none sm:col-span-1">
                  <span className="text-[11px] text-grey/50 sm:sr-only">How far a listen gets</span>
                  {row.reach === null ? (
                    <span className="text-xs text-grey/50">set length not known</span>
                  ) : (
                    <>
                      <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-card bg-white/[0.07]">
                        <span
                          className="block h-full bg-gold"
                          style={{ width: `${row.reach * 100}%` }}
                        />
                      </span>
                      <span className="w-9 text-right font-mono text-xs text-grey/70">
                        {Math.round(row.reach * 100)}%
                      </span>
                    </>
                  )}
                </span>
              </>
            )}
            <Stat label="Saved">{row.saves}</Stat>
          </li>
        ))}
      </ul>
    </div>
  );
}
