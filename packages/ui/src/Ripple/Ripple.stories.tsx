import type { Meta, StoryObj } from "@storybook/react-vite";
import { PlayIcon } from "../icons";
import { useRipple } from "./Ripple";

function RippleDemo() {
  const round = useRipple("round");
  const square = useRipple("square");
  return (
    <div className="flex items-center gap-10 p-10">
      <button
        type="button"
        aria-label="Play set"
        onClick={round.trigger}
        className="relative flex items-center justify-center w-14 h-14 rounded-full border-2 border-gold text-grey"
      >
        <PlayIcon />
        {round.rings}
      </button>
      <button
        type="button"
        onClick={square.trigger}
        className="relative border-2 border-grey/20 px-6 py-4 text-sm text-grey"
      >
        <span className="text-gold">›</span> play_latest
        {square.rings}
      </button>
    </div>
  );
}

const meta = { title: "Ripple", render: () => <RippleDemo /> } satisfies Meta;

export default meta;

/** One ring per press: round from the ▶, square from play_latest. */
export const Play: StoryObj<typeof meta> = {};
