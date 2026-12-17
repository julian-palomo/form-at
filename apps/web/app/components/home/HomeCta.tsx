import { cn, usePress, usePulseOnView, useRipple } from "@form-at/ui";
import { Link, type LinkProps } from "@tanstack/react-router";
import type { CSSProperties, ReactNode } from "react";

// The home page's one heavyweight control: full width, the gold "›", a
// border that pulses. A button when it acts in place (the play toggle), a
// link when it navigates (the night's tickets), so a link keeps a link's
// behaviour: preload, open in a new tab, the address on hover.
//
// The pulse starts after `pulseDelay`, the page's fade-in, so the label is
// read before the border starts breathing. The pulse runs its two cycles
// (--animate-border-pulse) and stops. `pulse={false}` is for a control
// that isn't asking for anything, such as the way to a ticket already bought.
// `pulseOnView` reruns the two cycles each time it comes into view (the buy
// button) instead of only on load.
//
// It presses like a card (0.985). `ripple` sends one square gold ring out
// on a press: the caller sets it when the press starts the music.

const ctaClass =
  "relative flex items-center justify-center gap-4 self-center w-full sm:px-24 border-2 border-grey/20 px-6 py-4 text-sm sm:text-base text-grey hover:border-purple hover:text-white hover:cursor-pointer transition-colors shadow-[0_0_15px_rgba(197,133,56,0.2)] hover:shadow-[0_0_25px_rgba(197,133,56,0.4)]";

type Shared = {
  children: ReactNode;
  className?: string;
  /** The page's fade-in, merged over the pulse. */
  style?: CSSProperties;
  pulse?: boolean;
  pulseDelay?: string;
  pulseOnView?: boolean;
  ripple?: boolean;
  /** It plays or pauses the music, which answers: no interface sound. */
  playsMusic?: boolean;
  onClick?: () => void;
};

type HomeCtaProps = Shared & { to?: LinkProps["to"]; params?: LinkProps["params"] };

export function HomeCta({
  children,
  className,
  style,
  pulse = true,
  pulseDelay = "0s",
  pulseOnView = false,
  ripple = false,
  playsMusic = false,
  onClick,
  to,
  params,
}: HomeCtaProps) {
  const view = usePulseOnView<HTMLElement>();
  const press = usePress<HTMLElement>(0.985, view.ref);
  const rings = useRipple("square");
  const pulsing = pulse && (!pulseOnView || view.inView);
  const ctaStyle: CSSProperties = { ...style, animationDelay: pulsing ? pulseDelay : undefined };
  const pulseClass = pulsing && "motion-safe:animate-border-pulse";
  const handleClick = () => {
    if (ripple) rings.trigger();
    onClick?.();
  };
  const content = (
    <>
      <span className="text-gold">›</span>
      <span>{children}</span>
      {rings.rings}
    </>
  );

  if (to !== undefined) {
    return (
      <Link
        to={to}
        params={params}
        preload="intent"
        ref={press.ref}
        {...press.props}
        onClick={handleClick}
        data-ui-sound={playsMusic ? "off" : undefined}
        className={cn(ctaClass, pulseClass, className)}
        style={ctaStyle}
        suppressHydrationWarning
      >
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      ref={press.ref}
      {...press.props}
      onClick={handleClick}
      data-ui-sound={playsMusic ? "off" : undefined}
      className={cn(ctaClass, pulseClass, className)}
      style={ctaStyle}
      suppressHydrationWarning
    >
      {content}
    </button>
  );
}
