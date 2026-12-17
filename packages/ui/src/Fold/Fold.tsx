import type { ReactNode } from "react";
import { cn } from "../cn";
import { motion } from "../tokens";

// Folds its content open and shut by animating the grid row from 0fr to 1fr,
// which needs no measured height. Shut, the content is out of the tab order
// and the accessibility tree. The toggle that opens it, with its
// `aria-expanded`, belongs to the caller.
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] ease-out",
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
      )}
      style={{ transitionDuration: `${motion.panelFoldMs}ms` }}
    >
      <div className="overflow-hidden min-h-0" aria-hidden={!open} inert={!open}>
        {children}
      </div>
    </div>
  );
}
