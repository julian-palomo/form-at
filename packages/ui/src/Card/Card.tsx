import { type ReactNode, useState } from "react";
import { cn } from "../cn";
import { motion } from "../tokens";
import { usePress } from "../usePress/usePress";

/** Picks the card's visual treatment:
 *  - `default` — neutral grey border, hover shifts to purple. Use for list items.
 *  - `cta` — gold border with pulsing glow, matching the home + `play_set` CTAs.
 *    Use when the card is the primary action on the page (e.g. the next event). */
type CardVariant = "default" | "cta";

interface CardProps {
  /** Pre-rendered image element for the artwork slot — the caller renders its
   *  own `<Image>` (or any element); Card owns only the slot's sizing/border/
   *  overflow wrapper, not the image internals, since this package doesn't
   *  know the app's asset URL convention. */
  image?: ReactNode;
  /** Primary text (title, name, etc.) - optional if using children */
  primary?: string;
  /** Secondary text (artist, subtitle, etc.) - optional if using children */
  secondary?: string;
  /** Right-side action button */
  action?: ReactNode;
  /** Callback when card is clicked */
  onClick?: () => void;
  /** Optional className for styling */
  className?: string;
  /** Index for staggered animation */
  animationDelay?: number;
  /** Whether the card rises in when it mounts. Read once, at mount: a list
   *  that changes under a search passes false for the cards it brings in,
   *  and the cards already there keep the entry they started with. */
  entry?: boolean;
  /** Dynamic children for flexible content */
  children?: ReactNode;
  /** Visual treatment — see CardVariant for the catalog. Defaults to `default`. */
  variant?: CardVariant;
  /** When true, the image is hidden below `sm` so phone widths get the full
   * row for text. Use for set cards (list view doesn't need the artwork); keep
   * off for DJ cards where the photo is the identity. */
  hideImageOnMobile?: boolean;
}

const variantClass: Record<CardVariant, string> = {
  default: "border border-grey/10 hover:border-purple",
  cta: "border-2 border-gold shadow-[0_0_15px_rgba(197,133,56,0.2)] hover:shadow-[0_0_25px_rgba(197,133,56,0.4)]",
};

export function Card({
  image,
  primary,
  secondary,
  action,
  onClick,
  className,
  animationDelay = 0,
  entry = true,
  children,
  variant = "default",
  hideImageOnMobile = false,
}: CardProps) {
  // Entries start cardStaggerMs apart, capped so the last card of a long list
  // starts within cardStaggerMaxMs. The entry (and the CTA's pulse) are
  // classes behind motion-safe, so with reduced motion no animation is
  // attached at all; only the delay is inline.
  const entryDelay = `${Math.min(animationDelay * motion.cardStaggerMs, motion.cardStaggerMaxMs)}ms`;
  const [playsEntry] = useState(entry);
  const entryClass = !playsEntry
    ? null
    : variant === "cta"
      ? "motion-safe:animate-card-in-pulse"
      : "motion-safe:animate-card-in";
  const animationStyle = !playsEntry
    ? undefined
    : { animationDelay: variant === "cta" ? `${entryDelay}, 0s` : entryDelay };
  const press = usePress<HTMLElement>(0.985);

  const containerClass = cn(
    // Mobile drops the inter-child gap to 4px (gap-1) so the text column
    // gets back the 12px the old gap-4 was eating beside the action
    // cluster — at iPhone SE widths that 12px is the difference between
    // "Brandon Lee Vear @ Form:at 002" reading clean vs truncating
    // mid-name. sm+ keeps gap-4 because DJ cards on tablet/desktop have a
    // visible image that needs the wider breathing room from the text.
    "flex items-center gap-1 2xs:gap-4 p-4 transition-all mb-8 rounded-card group text-left w-full",
    variantClass[variant],
    entryClass,
    onClick && "cursor-pointer",
    className,
  );
  const content = (
    <>
      {image && (
        <div
          className={cn(
            "shrink-0 w-16 h-16 sm:w-28 sm:h-28 bg-black/40 border border-grey/20 overflow-hidden rounded-card",
            hideImageOnMobile && "hidden sm:block",
          )}
        >
          {image}
        </div>
      )}

      <div className="flex-1 min-w-0">
        {children ? (
          children
        ) : (
          <>
            <p className="text-sm sm:text-base tracking-tight truncate">{primary}</p>
            {secondary && <p className="text-xs sm:text-sm text-grey truncate">{secondary}</p>}
          </>
        )}
      </div>
    </>
  );

  // When the card has an `action` (e.g. a play button), the outer element can't
  // be a <button> — nesting interactive elements is invalid HTML. We fall back
  // to a div with explicit ARIA + keyboard handling so screen readers still see
  // it as activatable.
  if (action) {
    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      // Only react to keydowns that land on the wrapper itself — otherwise
      // Enter/Space on a nested action button (which only guards the mouse
      // path via stopPropagation) would bubble up and fire onClick too,
      // double-activating: the intended action AND an unwanted navigation.
      if (onClick && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        onClick();
      }
    };
    return (
      <div
        ref={press.ref}
        {...press.props}
        onClick={onClick}
        onKeyDown={(e) => {
          press.props.onKeyDown(e);
          handleKeyDown(e);
        }}
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        className={containerClass}
        style={animationStyle}
      >
        {content}
        <div className="shrink-0">{action}</div>
      </div>
    );
  }

  // No nested action — render as a real <button> for native a11y + keyboard.
  if (onClick) {
    return (
      <button
        ref={press.ref}
        {...press.props}
        type="button"
        onClick={onClick}
        className={containerClass}
        style={animationStyle}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={containerClass} style={animationStyle}>
      {content}
    </div>
  );
}
