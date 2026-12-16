import { cn } from "@form-at/ui";
import { Link } from "@tanstack/react-router";
import type { Night } from "~/utils/nights";

// Chooses the night the page is about. Each night is a link, so a chosen
// night has its own address and the browser's back button undoes the choice.
export function NightPicker({ nights, chosen }: { nights: Night[]; chosen: Night }) {
  return (
    <nav aria-label="night" className="flex justify-center">
      <div className="inline-flex max-w-full flex-wrap justify-center overflow-hidden rounded-card border border-grey/20">
        {nights.map((night) => (
          <Link
            key={night.id}
            to="/tickets"
            search={{ night: night.id }}
            aria-current={night.id === chosen.id ? "true" : undefined}
            className={cn(
              "px-3 py-2.5 text-sm",
              night.id === chosen.id ? "bg-white/10 text-white" : "text-grey/70 hover:text-white",
            )}
          >
            {night.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
