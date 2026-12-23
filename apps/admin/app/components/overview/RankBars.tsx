import { cn } from "@form-at/ui";

type Row = {
  /** Tells apart two rows with the same label. */
  key?: string;
  label: string;
  /** Null for a row that was not read: it gets no bar, only its `shown` words. */
  value: number | null;
  shown: string;
};

// Horizontal bars for a short list: each row's bar is its share of the
// largest value, and the value itself is written beside it. The rows keep
// the order they are given in.
export function RankBars({
  rows,
  label,
  hasWideValues = false,
}: {
  rows: Row[];
  /** Names the list for a screen reader. */
  label?: string;
  /** Room for a value of two parts, "103 · £1,236". */
  hasWideValues?: boolean;
}) {
  const largest = Math.max(...rows.map((row) => row.value ?? 0), 0);
  return (
    <ul aria-label={label} className="mt-2 space-y-2">
      {rows.map((row) => {
        const share = row.value !== null && largest > 0 ? (row.value / largest) * 100 : 0;
        return (
          <li
            key={row.key ?? row.label}
            className={cn(
              "grid items-center gap-2.5 text-sm",
              hasWideValues
                ? "grid-cols-[minmax(0,9rem)_1fr_6.5rem]"
                : "grid-cols-[minmax(0,9rem)_1fr_3.5rem]",
            )}
          >
            {/* A long name wraps inside its column and never widens the page. */}
            <span className="text-white [overflow-wrap:anywhere]">{row.label}</span>
            {row.value === null ? (
              // Words where the bar would be: an unread row is never drawn as a zero.
              <span className="col-span-2 text-right font-mono text-xs text-grey/70">
                {row.shown}
              </span>
            ) : (
              <>
                <span className="h-2.5 overflow-hidden rounded-card bg-white/[0.07]">
                  <span data-bar className="block h-full bg-gold" style={{ width: `${share}%` }} />
                </span>
                <span className="text-right font-mono text-xs text-grey/70">{row.shown}</span>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
