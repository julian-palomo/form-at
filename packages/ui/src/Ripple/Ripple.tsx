import { type ReactNode, useRef, useState } from "react";
import { cn } from "../cn";
import { prefersReducedMotion } from "../reducedMotion";
import { motion } from "../tokens";

type RippleShape = "round" | "square";

/**
 * One gold ring that grows out of a play control to 1.7x and fades
 * (--animate-ripple), once per `trigger()`. Render `rings` inside the
 * control, which must be `relative`. Each ring is removed after rippleMs,
 * whether or not its animation ran (a hidden tab runs none). Nothing is
 * added with reduced motion.
 */
export function useRipple(shape: RippleShape): { trigger: () => void; rings: ReactNode } {
  const [ids, setIds] = useState<number[]>([]);
  const next = useRef(0);

  const trigger = () => {
    if (prefersReducedMotion()) return;
    next.current += 1;
    const id = next.current;
    setIds((current) => [...current, id]);
    window.setTimeout(
      () => setIds((current) => current.filter((other) => other !== id)),
      motion.rippleMs,
    );
  };

  const rings = ids.map((id) => (
    <span
      key={id}
      aria-hidden="true"
      data-ripple
      className={cn(
        "pointer-events-none absolute inset-0 border-2 border-gold animate-ripple",
        shape === "round" && "rounded-full",
      )}
    />
  ));

  return { trigger, rings };
}
