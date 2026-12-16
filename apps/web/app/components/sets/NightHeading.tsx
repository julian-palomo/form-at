import { Heading } from "@form-at/ui";
import { fmtShortDate } from "~/utils/fmt";

// A night's heading above its sets: the name on the left, the date on the
// right, on one line with the cards' edges.
export function NightHeading({ title, date }: { title: string; date: string }) {
  return (
    <Heading className="flex items-baseline justify-between gap-4 mb-6 text-grey">
      <span className="truncate">
        <span className="text-gold mr-1" aria-hidden="true">
          ›
        </span>
        {title}
      </span>
      <span className="font-mono text-xs tracking-widest shrink-0">{fmtShortDate(date)}</span>
    </Heading>
  );
}
