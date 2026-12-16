import { cn } from "@form-at/ui";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { getNavOrigin } from "~/utils/navOrigin";
import { riseBlocks } from "~/utils/riseBlocks";

interface PageLayoutProps {
  children: ReactNode;
  /** Phones: clear exactly the fixed chrome (--fit-pb, global.css) instead
   *  of pb-40, so a page sized to fit the screen doesn't scroll. Home only:
   *  other pages scroll anyway and keep the roomier default. */
  fitBottom?: boolean;
}

export function PageLayout({ children, fitBottom = false }: PageLayoutProps) {
  // Read once, when this page mounts: how it was reached decides its entrance.
  const [origin] = useState(getNavOrigin);
  const mainRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (origin === "tap" && mainRef.current) riseBlocks(mainRef.current);
  }, [origin]);
  return (
    <main
      ref={mainRef}
      className={cn(
        // px-6 only below md: above that, max-w-2xl + mx-auto already provides
        // the breathing room and inner padding is invisible against the
        // centring gap. Pad only when the container hasn't hit its max-width.
        //
        // pb-40 (160px) clears the fixed bottom chrome: mobile BottomNav (55) +
        // MobileMiniPlayer (56) + iOS safe-area (~34) ≈ 145px; desktop's
        // two-row player ≈ 120px. One unified value — tracking each surface
        // exactly would add responsive complexity for ~16px nobody notices,
        // except on home (fitBottom), which is sized to fit the screen: pb-40
        // over-reserves ~50px on Android, where the inset is 0, which would
        // make a page sized to the screen scroll.
        //
        // `flex-1` participates in the app-wide sticky-footer layout (body is
        // `min-h-dvh flex flex-col`, see __root.tsx): this <main> claims the
        // viewport-minus-header slice handed down, so inner `flex-1`s resolve
        // to real space instead of a no-op.
        //
        // Each route mounts its own PageLayout, so its entrance is the page
        // change. After a tap, its first blocks rise (riseBlocks) while the
        // old page leaves (PageLeave). On a page load or a swipe, it fades
        // in over the swipe's 220ms.
        "flex-1 flex flex-col px-6 md:px-0 font-mono max-w-2xl mx-auto w-full",
        origin !== "tap" && "animate-fade-in",
        fitBottom ? "pb-(--fit-pb) sm:pb-40" : "pb-40",
      )}
      suppressHydrationWarning
    >
      {children}
    </main>
  );
}
