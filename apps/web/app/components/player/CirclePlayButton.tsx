import { PauseIcon, PlayIcon, cn, usePress, useRipple } from "@form-at/ui";

import type React from "react";

interface CirclePlayButtonProps {
  isThisPlaying: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}

// A set's ▶: presses to 0.96, and a press that starts the set sends one gold
// ring out (a press that pauses doesn't). Its border pulses twice on load
// only; it never pulses again on coming into view, unlike the buy buttons.
export function CirclePlayButton({ isThisPlaying, onClick, className }: CirclePlayButtonProps) {
  const press = usePress<HTMLButtonElement>(0.96);
  const ripple = useRipple("round");

  return (
    <button
      type="button"
      ref={press.ref}
      {...press.props}
      className={cn(
        "relative flex items-center justify-center shrink-0 w-14 h-14 sm:w-22 sm:h-22 rounded-full border-2 transition-all duration-300 text-grey cursor-pointer hover:scale-110 hover:text-gold",
        isThisPlaying
          ? "border-purple bg-purple/10 shadow-[0_0_15px_rgba(67,67,122,0.3)] text-gold"
          : "border-gold shadow-[0_0_10px_rgba(197,133,56,0.1)] hover:shadow-[0_0_20px_rgba(197,133,56,0.4)] motion-safe:animate-border-pulse",
        className,
      )}
      onClick={(e) => {
        if (!isThisPlaying) ripple.trigger();
        onClick(e);
      }}
      // No interface sound: the music answers (UiSounds).
      data-ui-sound="off"
      aria-label={isThisPlaying ? "Pause set" : "Play set"}
    >
      <span>{isThisPlaying ? <PauseIcon /> : <PlayIcon />}</span>
      {ripple.rings}
    </button>
  );
}
