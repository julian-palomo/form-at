import { motion } from "@form-at/ui/tokens";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { NavLinks } from "~/components/NavLinks";

export function Header() {
  // The desktop nav links fade in over the first visit's 600ms, as an opacity
  // transition rather than a keyframe so they never appear, vanish and fade
  // on first paint (full diagnosis in BottomNav). The wordmark has its own
  // entrance instead. Lives in __root.tsx: mounts once per page load, never
  // on in-app navigation.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(true);
  }, []);

  // On phones the top padding and the gap below shrink on short screens (the
  // --fit-* values in global.css; from about 800px of height they're the old
  // pt-10 / mb-8), part of what lets the home page fit above the bottom
  // chrome. Every page shares the header, so they all get it and it doesn't
  // jump between pages.
  //
  // The top padding is never less than the iOS status bar plus 8px. The app
  // draws under a black-translucent status bar (viewport-fit=cover and
  // apple-mobile-web-app-status-bar-style in rootHead.ts), so in standalone
  // the logo would otherwise sit under the clock / notch — the same reason
  // FullPlayer's header pads by env(safe-area-inset-top). Where the inset is
  // 0 (browser tabs, Android, Playwright) the max() is a no-op.
  //
  // The logo box is cropped to the wordmark's ink so that centring the box
  // centres the letters. wordmark.png is 1500×1500 with the ink at x 260–1239,
  // y 684–815; the translate moves that corner to the box's top-left, and the
  // box is the ink's size at the image's rendered width (65.33% × 8.8% of it).
  // max-w-none matters: Tailwind's preflight caps every img at max-width 100%,
  // which would shrink the image to the box and break the crop. The Link
  // keeps the header's original 40px / 44px height so nothing below moves.
  return (
    <header className="flex items-center justify-center px-6 md:px-0 pt-[max(var(--fit-header-pt),calc(env(safe-area-inset-top)_+_8px))] mb-(--fit-header-mb) sm:pt-10 sm:mb-12 sm:justify-between max-w-2xl mx-auto w-full">
      <Link
        to="/"
        // UiSounds: going home changes section, so it ticks like a nav tab.
        data-sound="tick"
        className="block h-[40px] sm:h-[44px] hover:opacity-70 transition-opacity shrink-0"
      >
        {/* The wordmark entrance: an old monitor switching on, on the first
            paint of every page load, which is exactly when the header
            mounts. It's CSS in the server's HTML, so it never waits on
            hydration. Off with reduced motion. */}
        <div className="overflow-hidden w-[183px] h-[25px] sm:w-[203px] sm:h-[28px] bg-black motion-safe:animate-wordmark-on">
          <img
            src="/wordmark.png"
            alt="Form:at"
            fetchPriority="high"
            decoding="sync"
            className="max-w-none w-[280px] sm:w-[310px] -translate-x-[17.32%] -translate-y-[45.6%] mix-blend-screen"
          />
        </div>
      </Link>

      <NavLinks
        className="hidden sm:flex items-center gap-6"
        itemClassName="text-xs text-grey hover:text-white transition-colors tracking-widest uppercase"
        style={{
          opacity: visible ? 1 : 0,
          transition: `opacity ${motion.firstVisitMs}ms ease-out`,
        }}
        activeClassName="text-gold"
      />
    </header>
  );
}
