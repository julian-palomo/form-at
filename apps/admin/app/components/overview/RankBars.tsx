// Horizontal bars for a short ranked list: each row's bar is its share of the
// largest value, and the value itself is written beside it.
export function RankBars({
  rows,
  label,
}: {
  rows: { label: string; value: number; shown: string }[];
  /** Names the list for a screen reader. */
  label?: string;
}) {
  const largest = Math.max(...rows.map((row) => row.value), 0);
  return (
    <ul aria-label={label} className="mt-2 space-y-2">
      {rows.map((row) => {
        const share = largest > 0 ? (row.value / largest) * 100 : 0;
        return (
          <li
            key={row.label}
            className="grid grid-cols-[minmax(0,9rem)_1fr_3.5rem] items-center gap-2.5 text-sm"
          >
            {/* A long name wraps inside its column and never widens the page. */}
            <span className="break-words text-white [overflow-wrap:anywhere]">{row.label}</span>
            <span className="h-2.5 overflow-hidden rounded-card bg-white/[0.07]">
              <span className="block h-full bg-gold" style={{ width: `${share}%` }} />
            </span>
            <span className="text-right font-mono text-xs text-grey/70">{row.shown}</span>
          </li>
        );
      })}
    </ul>
  );
}
