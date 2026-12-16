import { getCityForSet } from "@form-at/data/events";
import type { MusicSet } from "@form-at/data/sets";
import { Card } from "@form-at/ui";
import { useNavigate } from "@tanstack/react-router";
import { CardArtwork } from "~/components/CardArtwork";
import { SaveForOfflineIconButton } from "~/components/SaveForOfflineIconButton";
import { ShareIconButton } from "~/components/ShareIconButton";
import { CirclePlayButton } from "~/components/player";
import { useStore } from "~/store";
import { fmtSetLength } from "~/utils/fmt";

// Unified set-list card, rendered by BOTH `/sets/index.tsx` and
// `/djs/$djId.tsx`'s "played by this DJ" list. Both surfaces render this exact
// component so their action slots can't drift apart — don't fork the body
// markup per consumer, which is the drift this component exists to remove.
//
// Takes only `set` + `index` deliberately: the navigation target, the playing
// check, and the action-button wiring are internalized rather than passed in,
// which is what makes parity structural instead of conventional.
// Background: docs/PWA_PROGRESS.md's "Cosmetic backlog" → Set card abstraction.
//
// `underNight` is for a list that already names the night and its date in a
// heading above the card: the card then shows the set's length in their
// place, instead of repeating them on every card.
type Props = {
  set: MusicSet;
  index: number;
  underNight?: boolean;
  /** Card's `entry`: false for a card a search or filter brings in. */
  entry?: boolean;
};

export function SetCard({ set, index, underNight = false, entry = true }: Props) {
  const navigate = useNavigate();
  const playTrack = useStore((s) => s.playTrack);
  const nowPlaying = useStore((s) => s.nowPlaying);
  const isPlaying = useStore((s) => s.isPlaying);
  const isThisPlaying = nowPlaying?.id === set.id && isPlaying;
  // Resolved via the set's linked event, never `set.venue` (free text, no
  // longer read — see MusicSet.eventId's own comment) — undefined for a set
  // with no eventId, in which case the segment below drops cleanly.
  const city = getCityForSet(set);
  const length = fmtSetLength(set.duration);

  return (
    <Card
      image={
        set.artwork && (
          <CardArtwork src={set.artwork} alt={set.title} originalUrl={set.artworkOriginalUrl} />
        )
      }
      hideImageOnMobile
      onClick={() => navigate({ to: "/sets/$setId", params: { setId: set.id } })}
      action={
        <div className="flex items-center gap-1">
          <SaveForOfflineIconButton set={set} />
          <ShareIconButton set={set} />
          <CirclePlayButton
            isThisPlaying={isThisPlaying}
            onClick={(e) => {
              e.stopPropagation();
              playTrack(set);
            }}
          />
        </div>
      }
      animationDelay={index}
      entry={entry}
    >
      {underNight ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm sm:text-base tracking-tight truncate">{set.artist}</p>
          {length && <p className="text-xs sm:text-sm text-grey truncate">{length}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {/* Phone widths (<sm): DJ on row 1, night on row 2, date on row 3.
              One combined "{artist} @ {title}" line would be cut at iPhone SE
              375px for a long name like "Brandon Lee Vear". sm+ has room for
              the single line with the date and the city under it. */}
          <p className="text-sm tracking-tight truncate sm:hidden">{set.artist}</p>
          <p className="text-xs tracking-tight truncate sm:hidden">
            @<span className="pl-1">{set.title}</span>
          </p>
          <p className="text-xs text-grey truncate sm:hidden"> {set.date}</p>

          <p className="hidden sm:block sm:text-base tracking-tight truncate">
            {set.artist} @ {set.title}
          </p>
          <p className="hidden sm:block sm:text-sm text-grey truncate">
            {set.date}
            {set.date && city && " · "}
            {city}
          </p>
        </div>
      )}
    </Card>
  );
}
