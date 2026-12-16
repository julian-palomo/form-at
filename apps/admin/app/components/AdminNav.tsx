import { BracketLabel, cn } from "@form-at/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import type { AccessRole } from "~/utils/accessRole";

// Sections config — adding "notifications"/"sessions" later is just
// appending another entry here. Not the public site's Header (that's
// marketing nav); this is an internal tool's section switcher.
const links = [
  { to: "/dashboard", label: "dashboard", onPhone: false },
  { to: "/notifications", label: "notifications", onPhone: false },
  { to: "/sets", label: "sets", onPhone: false },
  { to: "/door", label: "door", onPhone: true },
  { to: "/tickets", label: "tickets", onPhone: false },
  { to: "/links", label: "links", onPhone: true },
] as const;

/** The sections a role sees in the nav: the door alone for a door-only person. */
export function navLinksFor(role: AccessRole) {
  return role === "door" ? links.filter((link) => link.to === "/door") : links;
}

export function AdminNav({ viewerRole }: { viewerRole: AccessRole }) {
  const { location } = useRouterState();

  return (
    // A phone shows the door and links only: the two sections used from a
    // phone. The other sections stay reachable by URL.
    // flex-wrap plus tighter mobile gap/padding: the wordmark and all six
    // labels don't fit one line at narrow widths, and without wrapping they pushed
    // the whole page 10px wider than the viewport (horizontal scroll on every
    // admin page). Desktop spacing is unchanged from sm: up. Bracket labels
    // must never split, so wrapping has to happen between links, not inside
    // them — BracketLabel owns its own whitespace-nowrap, which is what makes
    // this safe.
    <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 sm:gap-6 sm:px-6 border-b border-grey/10">
      <span className="font-display text-lg lowercase text-gold">form:at admin</span>
      {navLinksFor(viewerRole).map(({ to, label, onPhone }) => {
        const isActive = location.pathname.startsWith(to);
        return (
          <Link
            key={to}
            to={to}
            className={cn(
              "font-display text-lg lowercase",
              isActive && "text-white",
              !onPhone && "hidden sm:inline",
            )}
          >
            {isActive ? <BracketLabel>{label}</BracketLabel> : label}
          </Link>
        );
      })}
    </nav>
  );
}
