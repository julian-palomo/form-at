import { cn } from "@form-at/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { AccessRole } from "~/utils/accessRole";
import { activeSection, sectionsFor } from "~/utils/sections";

const barItem = "flex flex-col items-center gap-0.5 pt-2 text-[11px]";
const glyph = "text-lg leading-6";

// The shell's nav below `sm`: a top bar with the wordmark, and a bar fixed to
// the bottom edge with the sections used most plus More, which opens a sheet
// with the rest. A door-only person has one section, so gets its link in the
// top bar and no bottom bar.
export function PhoneNav({ viewerRole }: { viewerRole: AccessRole }) {
  const { location } = useRouterState();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const firstSheetLink = useRef<HTMLAnchorElement>(null);

  const closeMore = () => {
    setMoreOpen(false);
    moreButton.current?.focus();
  };

  useEffect(() => {
    if (!moreOpen) return;
    firstSheetLink.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMoreOpen(false);
      moreButton.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  const active = activeSection(location.pathname);
  const sections = sectionsFor(viewerRole);
  const inBar = sections.filter((section) => section.phone === "bar");
  const behindMore = sections.filter((section) => section.phone === "more");
  const hasBar = viewerRole === "admin";
  const moreIsActive = active?.phone === "more";

  return (
    <div className="sm:hidden font-sans">
      <header className="flex items-center gap-4 border-b border-grey/10 px-4 py-3">
        <span className="font-display text-lg lowercase text-gold">form:at admin</span>
        {!hasBar &&
          sections.map((section) => (
            <Link
              key={section.to}
              to={section.to}
              aria-current={section === active ? "page" : undefined}
              className="ml-auto text-sm text-white"
            >
              {section.label}
            </Link>
          ))}
      </header>

      {hasBar && moreOpen && (
        <>
          {/* Escape closes the sheet from the keyboard, so the scrim stays
              out of the tab order. */}
          <button
            type="button"
            data-testid="more-scrim"
            aria-label="close the sheet"
            tabIndex={-1}
            onClick={closeMore}
            className="fixed inset-0 z-[60] bg-black/60"
          />
          <div
            id="more-sections"
            // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this groups links
            role="group"
            aria-label="more sections"
            className="fixed inset-x-0 bottom-[var(--admin-bar)] z-[60] border-t border-grey/10 bg-black px-4 pb-2"
          >
            {behindMore.map((section, index) => (
              <Link
                key={section.to}
                ref={index === 0 ? firstSheetLink : undefined}
                to={section.to}
                onClick={() => setMoreOpen(false)}
                aria-current={section === active ? "page" : undefined}
                className={cn(
                  "block border-b border-grey/10 py-4 text-center text-base last:border-b-0",
                  section === active ? "text-gold" : "text-white",
                )}
              >
                {section.label}
              </Link>
            ))}
          </div>
        </>
      )}

      {hasBar && (
        <nav
          aria-label="sections"
          className={cn(
            "fixed inset-x-0 bottom-0 grid h-[var(--admin-bar)] grid-cols-5 border-t border-grey/10 bg-black pb-[env(safe-area-inset-bottom)]",
            // Above the sheet's scrim while the sheet is open, so More stays
            // tappable; otherwise under the door's scanner and its scan strip.
            moreOpen ? "z-[70]" : "z-30",
          )}
        >
          {inBar.map((section) => {
            const isActive = section === active && !moreOpen;
            return (
              <Link
                key={section.to}
                to={section.to}
                onClick={() => setMoreOpen(false)}
                aria-current={section === active ? "page" : undefined}
                className={cn(barItem, isActive ? "text-gold" : "text-grey/60")}
              >
                <span aria-hidden="true" className={glyph}>
                  {section.glyph}
                </span>
                {section.label}
              </Link>
            );
          })}
          <button
            ref={moreButton}
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            aria-expanded={moreOpen}
            aria-controls="more-sections"
            aria-current={moreIsActive ? "true" : undefined}
            className={cn(barItem, moreIsActive || moreOpen ? "text-gold" : "text-grey/60")}
          >
            <span aria-hidden="true" className={glyph}>
              {"⋯"}
            </span>
            More
          </button>
        </nav>
      )}
    </div>
  );
}
