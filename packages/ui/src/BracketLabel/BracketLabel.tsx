import type { ReactNode } from "react";
import { motion } from "../tokens";

// Form:at's terminal-bracket label, rendered as gold (default) or red brackets
// around the caller's content. Brackets are the brand's "this is a CTA / status
// pill" idiom; encapsulating them here means callers pass just the label text
// and the gold/red bracket treatment lives in one place.
//
// Used directly when the container is NOT a button (Toast pill, NavLinks active
// state, anchor-based dropdown options in AddToCalendar / BookingsButton).
// Used indirectly by <Button variant="secondary" | "fail"> which wraps its
// children in this for a consistent look across button + non-button surfaces.
//
// Tone:
//   "gold" — the brand-active treatment for all normal CTAs / statuses
//   "red"  — the failure / destructive-context treatment (the SaveForOffline
//            quota-failed state, retry surfaces). NEVER swap red → gold; the
//            colour carries semantics, not decoration.

type BracketTone = "gold" | "red";

const toneClass: Record<BracketTone, string> = { gold: "text-gold", red: "text-red-400" };

export function BracketLabel({
  tone = "gold",
  children,
}: {
  tone?: BracketTone;
  children: ReactNode;
}) {
  const bracketClass = toneClass[tone];
  return (
    // whitespace-nowrap so `[` and `]` never split from their content across a
    // line wrap. Owned here rather than left to each caller to remember —
    // callers do forget, and an orphaned `]` on the next line reads as a
    // layout bug.
    // The brackets are inline-block so `translate` moves them: they close in
    // by 3px while a pressed Button holds them (tokens.css, data-bracket).
    // The spaces stay text inside the nowrap span, so spacing is unchanged.
    <span className="whitespace-nowrap">
      <span data-bracket="open" className={`inline-block ${bracketClass}`}>
        [
      </span>{" "}
      {children}{" "}
      <span data-bracket="close" className={`inline-block ${bracketClass}`}>
        ]
      </span>
    </span>
  );
}

type Point = { x: number; y: number };

/**
 * A bracket label's `[` and `]` on their own, each placed by `translate` at
 * a point the caller measured: the bottom nav's cursor, which glides between
 * tabs (motion.navCursorMs) where a BracketLabel would jump. The parent is
 * `relative`; `className` carries the label's font so the glyphs match.
 * `glide` is false for the first placement, so the cursor appears where it
 * is rather than flying in. Decorative: hidden from assistive tech.
 */
export function BracketCursor({
  open,
  close,
  glide,
  tone = "gold",
  className,
}: {
  open: Point;
  close: Point;
  glide: boolean;
  tone?: BracketTone;
  className?: string;
}) {
  const style = (at: Point) => ({
    transform: `translate(${at.x}px, ${at.y}px)`,
    transition: glide ? `transform ${motion.navCursorMs}ms ${motion.navCursorEasing}` : "none",
  });
  const glyphClass = `pointer-events-none absolute top-0 left-0 motion-reduce:transition-none ${toneClass[tone]} ${className ?? ""}`;
  return (
    <span aria-hidden="true">
      <span className={glyphClass} style={style(open)}>
        [
      </span>
      <span className={glyphClass} style={style(close)}>
        ]
      </span>
    </span>
  );
}
