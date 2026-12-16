import { cn } from "@form-at/ui";
import type { Change } from "~/utils/overviewSentences";

export type Tile = {
  label: string;
  /** The figure, already formatted; null when it couldn't be read. */
  value: string | null;
  /** What the figure is per: "a week", "today". */
  per: string;
  change: Change;
  /** The earlier figure, already formatted; null when it couldn't be read. */
  earlier: string | null;
};

function ChangeLine({ change, earlier }: Pick<Tile, "change" | "earlier">) {
  if (change.kind === "none") {
    return (
      <p className="mt-2 text-xs text-grey/50">{earlier ? `was ${earlier}` : "no comparison"}</p>
    );
  }
  const amount = change.kind === "percent" ? change.percent : change.count;
  const sign = amount > 0 ? "+" : amount < 0 ? "−" : "";
  const arrow = amount > 0 ? "▲" : amount < 0 ? "▼" : "=";
  const shown = `${sign}${Math.abs(amount)}${change.kind === "percent" ? "%" : ""}`;
  return (
    <p className="mt-2 text-xs">
      <span
        className={cn(
          amount > 0 && "text-emerald-400",
          amount < 0 && "text-red-400",
          amount === 0 && "text-grey/70",
        )}
      >
        {arrow} {shown}
      </span>
      {earlier && <span className="text-grey/50"> · was {earlier}</span>}
    </p>
  );
}

// The four figures that answer "are we growing?", each against the four
// weeks before. A figure that couldn't be read says so in words.
export function GrowthTiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          data-testid={`tile-${tile.label}`}
          className="min-w-0 rounded-card border border-grey/10 bg-white/[0.03] p-4"
        >
          <p className="text-xs text-grey/70">{tile.label}</p>
          {tile.value === null ? (
            <p className="mt-2 text-sm text-grey/70">couldn't read it</p>
          ) : (
            <>
              <p className="mt-1.5 font-mono text-2xl font-bold leading-tight sm:text-3xl">
                {tile.value}
              </p>
              <p className="text-xs text-grey/50">{tile.per}</p>
              <ChangeLine change={tile.change} earlier={tile.earlier} />
            </>
          )}
        </div>
      ))}
    </div>
  );
}
