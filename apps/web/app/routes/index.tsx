import { cn, prefersReducedMotion } from "@form-at/ui";
import { motion } from "@form-at/ui/tokens";
import { createFileRoute } from "@tanstack/react-router";
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ConsoleWriter } from "~/components/ConsoleWriter";
import { JsonLd } from "~/components/JsonLd";
import { PageLayout } from "~/components/PageLayout";
import { HomeCta } from "~/components/home/HomeCta";
import { HomeLinks } from "~/components/home/HomeLinks";
import { NightHome } from "~/components/home/NightHome";
import { useFirstLoad } from "~/hooks/useFirstLoad";
import { type HomeNight, useHomeNight } from "~/hooks/useHomeNight";
import { useTrackEvent } from "~/hooks/useTrackEvent";
import { useTypedOnce } from "~/hooks/useTypedOnce";
import { useStore } from "~/store";
import { pageHead } from "~/utils/head";
import { organizationLd } from "~/utils/jsonld";
import { getNavOrigin } from "~/utils/navOrigin";
import { riseBlocks } from "~/utils/riseBlocks";

const mainText =
  "Based in Glasgow, Form:at is an underground techno and electro initiative, dedicated to finding an analog soul in an increasingly digital world. Our operations are grassroots, building intimate, community-focused spaces where music is curated with care and mutual respect is prioritized. We create void points to escape the noise. Join us to disconnect and reconnect with the source.";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead({
      title: "Form:at",
      description: "Glasgow techno collective. Analog soul in a digital world.",
      path: "/",
    }),
  component: Home,
});

// The home page has two layouts, picked by useHomeNight: the night layout
// (NightHome) while the next night's tickets are on sale or this device
// holds one, and the listening layout (the manifesto and the play button)
// the rest of the time. Both end in the same link rows (HomeLinks). While
// the hook is still `pending` the page is empty under the header, so
// nothing is typed and then replaced.
function Home() {
  const night = useHomeNight();

  return (
    <PageLayout fitBottom>
      <JsonLd data={organizationLd()} />
      {night.state !== "pending" && <HomeBody night={night} />}
    </PageLayout>
  );
}

function HomeBody({ night }: { night: Exclude<HomeNight, { state: "pending" }> }) {
  const isFirstLoad = useFirstLoad();

  // How this body comes in. After a tap its blocks rise like any page's
  // (riseBlocks, called here because the body can mount after the page, once
  // the sale has answered). On a page load or a swipe it fades in, with an
  // opacity transition rather than a keyframe so it never appears, vanishes
  // and fades on first paint (full diagnosis in BottomNav.tsx): the first
  // visit's 600ms on the first load, a page change's 220ms otherwise. With
  // reduced motion it shows at once, with no transition at all.
  const [origin] = useState(getNavOrigin);
  const rootRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(origin === "tap");
  const [still, setStill] = useState(false);
  useLayoutEffect(() => {
    if (origin === "tap" && rootRef.current) riseBlocks(rootRef.current);
  }, [origin]);
  useEffect(() => {
    setStill(prefersReducedMotion());
    setVisible(true);
  }, []);
  const fadeDuration = `${isFirstLoad ? motion.firstVisitMs : motion.pageChangeMs}ms`;
  const fade: CSSProperties =
    origin === "tap"
      ? {}
      : {
          opacity: visible ? 1 : 0,
          transition: still ? "none" : `opacity ${fadeDuration} ease-out`,
        };

  return (
    // The night layout is taller, so above phone width it gives up the
    // listening layout's vertical padding to keep its button on screen.
    <div
      ref={rootRef}
      className={cn(
        "flex flex-col justify-start sm:justify-center",
        night.state === "night" ? "sm:py-2" : "sm:py-16",
      )}
    >
      {night.state === "night" ? (
        <NightHome
          event={night.event}
          ticketCount={night.ticketCount}
          style={fade}
          pulseDelay={fadeDuration}
        />
      ) : (
        <ListeningHome style={fade} pulseDelay={fadeDuration} />
      )}
      <HomeLinks style={fade} />
    </div>
  );
}

function ListeningHome({ style, pulseDelay }: { style: CSSProperties; pulseDelay: string }) {
  const isFirstLoading = useTypedOnce("home");
  const trackEvent = useTrackEvent();

  const nowPlaying = useStore((s) => s.nowPlaying);
  const isPlaying = useStore((s) => s.isPlaying);
  const playTrack = useStore((s) => s.playTrack);
  // The catalogue is newest-upload first (live D1 rows, ORDER BY created_at
  // DESC, over the snapshot), the same order /sets lists.
  const latestSet = useStore((s) => s.catalogueSets[0]);

  // A play/pause toggle for one set: the one loaded, or with nothing loaded
  // the newest. playTrack on the loaded set toggles it; called synchronously
  // from the tap, so the user gesture survives for audio.play().
  const listenSet = nowPlaying ?? latestSet;
  const handleListenClick = () => {
    trackEvent("home_play_click");
    if (listenSet) playTrack(listenSet);
  };
  const listenLabel = !nowPlaying ? "play_latest" : isPlaying ? "pause" : "resume_signal";

  return (
    <>
      {/* On phones every gap from here to the install slot, and the
          manifesto (fitToHeight), shrinks on a short screen so play, the
          links and install_the_app stay above the bottom chrome, mini player
          included: the --fit-* values in global.css. From about 800px of
          height they're the old fixed values. */}
      <div className="space-y-2 mb-(--fit-gap) sm:mb-12 min-h-[20dvh]">
        <ConsoleWriter isFirstLoading={isFirstLoading} fitToHeight>
          {mainText}
        </ConsoleWriter>
      </div>

      {/* The fade and the border pulse are independent properties, so they
          coexist; the pulse waits out the fade (pulseDelay). */}
      <HomeCta
        style={style}
        pulseDelay={pulseDelay}
        ripple={!isPlaying}
        playsMusic
        onClick={handleListenClick}
      >
        {listenLabel}
      </HomeCta>
    </>
  );
}
