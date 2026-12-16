import { useStorageEstimate } from "~/hooks/useStorageEstimate";
import { fmtBytes } from "~/utils/fmt";
import { spaceLeft } from "~/utils/savedSpace";

// The bar never draws thinner than this, so a few hundred MB out of tens of
// GB still shows as a mark instead of nothing.
const MIN_BAR_PERCENT = 3;

type Props = {
  /** The space used: the saved sets' stored bytes, summed. */
  bytes: number;
  /** How many sets are saved; a change re-reads the browser's estimate. */
  count: number;
};

// The space the saved sets take on this device and, where the browser gives a
// storage estimate, how much it says is left. The estimate is the browser's
// allowance for this site, not the phone's free space, hence "about". Without
// one, the bar and the second line are left out: never a 0 for a figure that
// could not be read.
export function SavedSpace({ bytes, count }: Props) {
  const left = spaceLeft(useStorageEstimate(count));
  const barPercent = left ? Math.max(MIN_BAR_PERCENT, left.usedShare * 100) : 0;

  return (
    <div className="mb-6 text-center">
      <p className="text-sm text-white tracking-widest">{fmtBytes(bytes)} on this phone</p>
      {left && (
        <>
          <div data-testid="space-bar" className="mt-3 h-1 bg-grey/20">
            <div className="h-1 bg-gold" style={{ width: `${barPercent}%` }} />
          </div>
          <p className="mt-2 text-[11px] text-grey tracking-widest">
            about {fmtBytes(left.freeBytes)} free for more
          </p>
        </>
      )}
    </div>
  );
}
