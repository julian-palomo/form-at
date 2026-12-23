import type { MusicSet } from "@form-at/data/sets";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { queueSignalForReplay } from "~/data/beacon-queue";
import { useStore } from "~/store";
import { getAdjacentSets } from "~/store/catalogueSlice";
import { knownDurationFor, wasServedFromIdb } from "~/store/playerSlice";
import { withAppContext } from "~/utils/audioUrl";
import { isDevModeActive } from "~/utils/devMode";
import { MAX_LISTENED_SECONDS } from "~/utils/playTracking";

// A shorter stretch isn't stored: `/api/signal` rejects it too.
const MIN_SEGMENT_SECONDS = 3;

// How often a playing set sends the time so far. It is the most a listener
// loses when the phone closes the app with no event to say so. Each
// checkpoint is a row in `plays`, so a shorter one costs more rows.
const CHECKPOINT_MS = 2 * 60 * 1000;

type AudioProps = {
  onPlay: () => void;
  onPause: () => void;
  onLoadStart: () => void;
  onCanPlay: () => void;
  onError: () => void;
  onEnded: () => void;
};

export type AudioPlayerResult = {
  loading: boolean;
  hasError: boolean;
  togglePlay: () => void;
  seek: (time: number) => void;
  audioProps: AudioProps;
};

export function useAudioPlayer(audioRef: RefObject<HTMLAudioElement | null>): AudioPlayerResult {
  const nowPlaying = useStore((s) => s.nowPlaying);
  const setIsPlaying = useStore((s) => s.setIsPlaying);
  const isPlaying = useStore((s) => s.isPlaying);
  const setLastPosition = useStore((s) => s.setLastPosition);
  const playTrack = useStore((s) => s.playTrack);
  // hasError lives in the store so PlaybackErrorToast (which doesn't share this
  // hook) can read it. Every failure path here MUST set it, otherwise users see
  // a silent stall instead of the retry toast.
  const hasError = useStore((s) => s.hasError);
  const setHasError = useStore((s) => s.setHasError);

  const [loading, setLoading] = useState(false);

  const playStartRef = useRef<number | null>(null);
  // One id per continuous engagement with a track — set when the track
  // effect below loads a NEW track (not on pause/resume of the current
  // one), unchanged across however many segments that engagement produces,
  // and regenerated on the next load (including returning to a track played
  // earlier — that's a new engagement, correctly a new session). Read
  // directly by `sendPlay` below so every segment beacon for one engagement
  // carries the same id; see schema.sql's `session_id` comment for why.
  const sessionIdRef = useRef<string | null>(null);
  // The last position the audio element reported for each set, in whole
  // seconds, keyed by set id. Kept per set, and keyed by the id stamped on
  // the element (`dataset.trackId`, written in the same step as `src`), not
  // read from `currentTime` when a beacon is sent: on a switch the element
  // already belongs to the next set, at 0, when the previous set's beacon
  // goes out.
  const lastPositionsRef = useRef(new Map<string, number>());
  const lastCheckpointRef = useRef<{
    session: string | null;
    position: number;
  } | null>(null);
  const nowPlayingRef = useRef<MusicSet | null>(nowPlaying);
  useEffect(() => {
    nowPlayingRef.current = nowPlaying;
  }, [nowPlaying]);

  // useCallback required — React Compiler cannot memoize functions that mutate refs
  const sendPlay = useCallback((track: MusicSet | null, now = Date.now()) => {
    if (!track || !playStartRef.current) return;
    const rawElapsed = Math.floor((now - playStartRef.current) / 1000);
    playStartRef.current = null;
    if (rawElapsed < MIN_SEGMENT_SECONDS) return;
    // This browser is the operator's own test rig — see devMode.ts. Reset
    // above already happened; nothing past this point should run.
    if (isDevModeActive()) return;

    // A segment can't legitimately exceed the track's own length — wall-clock
    // elapsed beyond that means real playback silently stopped (a stalled
    // buffer, a backgrounded/suspended tab) well before whatever flush
    // eventually reports it. Cap at the real decoded duration when it's
    // already known (playerSlice's `durations` cache, populated by
    // PlayerSeeker's `durationchange` listener — typically already set by
    // the time this fires, since MIN_LISTENED's 3s floor gives it a head
    // start, but NOT spec-guaranteed: a slow connection can fire the native
    // `play` event before `loadedmetadata`/`durationchange` do). When it
    // ISN'T known yet, fall back to MAX_LISTENED_SECONDS rather than leaving
    // this uncapped — "duration not cached yet" must degrade to "generously
    // capped", never to "no cap at all". See playTracking.ts.
    const knownDuration = knownDurationFor(useStore.getState().durations, track);
    const seconds = Math.min(rawElapsed, knownDuration ?? MAX_LISTENED_SECONDS);

    // `useStore.getState()` (not a selector) — same live-read pattern already
    // used elsewhere in this file (e.g. the Space-key handler) — reads
    // current offlineSets without adding reactivity to this callback's
    // stable `[]` deps.
    const isOffline = wasServedFromIdb(track.id, useStore.getState().offlineSets);
    const payload = {
      setId: track.id,
      setTitle: track.title,
      setArtist: track.artist,
      listenedSeconds: seconds,
      isOffline,
      sessionId: sessionIdRef.current,
      endPosition: lastPositionsRef.current.get(track.id) ?? null,
    };

    // Known-offline at call time (TECH_DEBT 4) — same `navigator.onLine`
    // check `canFetchPlaybackBytes` already uses (playerSlice.ts). Skip
    // `sendBeacon` entirely rather than let the browser accept-then-drop it:
    // `sendBeacon` has no failure callback, so "offline right now" is the
    // one case we CAN know about before even trying.
    const knownOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    const sent =
      !knownOffline &&
      navigator.sendBeacon(
        "/api/signal",
        new Blob([JSON.stringify(payload)], { type: "application/json" }),
      );
    // `sendBeacon` returning `false` means the browser rejected queuing it
    // (e.g. its own internal queue is full) — the online happy path is
    // untouched above; this only ever engages on a path that would
    // otherwise have silently lost the play count.
    if (!sent) void queueSignalForReplay(payload);
  }, []);

  // Sends the time listened so far without waiting for the segment to end; a
  // set that is still playing goes on in a new segment of the same listen.
  // The new segment starts where the last whole second sent ended, not now,
  // so the fraction isn't lost at each checkpoint. A stretch too short to be
  // stored is left running instead of being dropped.
  //
  // A set stalled on a lost connection fires no `pause`, so its clock keeps
  // running: when the position hasn't moved since the last checkpoint nothing
  // was heard, and the time is dropped instead of being sent at every hide.
  // useCallback: the effects below depend on its identity.
  const checkpoint = useCallback(() => {
    const track = nowPlayingRef.current;
    const start = playStartRef.current;
    const audio = audioRef.current;
    if (!track || !audio || start === null) return;
    const now = Date.now();
    const elapsed = Math.floor((now - start) / 1000);
    if (elapsed < MIN_SEGMENT_SECONDS) return;
    const session = sessionIdRef.current;
    // Read from the element, not from its last `timeupdate`: a hidden page
    // may get those late, and a set that did play would look stalled.
    const position = audio.currentTime;
    const last = lastCheckpointRef.current;
    if (last?.session === session && last.position === position) {
      playStartRef.current = now;
      return;
    }
    lastCheckpointRef.current = { session, position };
    sendPlay(track, now);
    if (!audio.paused) playStartRef.current = start + elapsed * 1000;
  }, [sendPlay, audioRef]);

  useEffect(() => {
    if (!nowPlaying) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement).tagName;
      if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(tag)) return;
      if ((e.target as HTMLElement).isContentEditable) return;
      e.preventDefault();
      const audio = audioRef.current;
      if (!audio) return;
      // Resume goes through the store's single gated writer; pause is
      // deliberately raw — it fetches nothing and must never be gated.
      if (useStore.getState().isPlaying) audio.pause();
      else useStore.getState().resumePlayback();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [nowPlaying, audioRef]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => {
      const trackId = audio.dataset.trackId;
      if (trackId) lastPositionsRef.current.set(trackId, Math.floor(audio.currentTime));
      const start = playStartRef.current;
      if (start !== null && Date.now() - start >= CHECKPOINT_MS) checkpoint();
    };
    audio.addEventListener("timeupdate", onTime);
    return () => audio.removeEventListener("timeupdate", onTime);
  }, [audioRef, checkpoint]);

  // Becoming hidden is the last thing a phone reliably tells a page: an app
  // swiped away or killed in the background fires neither `pagehide` nor
  // `beforeunload`. `pagehide` covers a page that closes while visible; when
  // both fire, the second finds nothing left to send.
  useEffect(() => {
    const handleLeave = () => {
      checkpoint();
      const audio = audioRef.current;
      const track = nowPlayingRef.current;
      if (audio && track && !audio.paused && audio.currentTime > 0) {
        useStore.getState().setLastPosition(track.id, Math.floor(audio.currentTime));
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") handleLeave();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handleLeave);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handleLeave);
    };
  }, [checkpoint, audioRef]);

  // True until a track has been mounted via this effect once. The very first
  // mount is the persist-rehydration restore — silent, paused, with a saved
  // position. We skip the loading flash for that case so the player doesn't
  // flicker through a "..." state on every reload.
  const isInitialRestore = useRef(true);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !nowPlaying) return;

    // New engagement with this track — fresh session id, not reused even if
    // this is the same track played earlier (see the ref's own comment).
    // Both cases below are a new engagement, so this comes before they part.
    // The position the track was left at in an earlier engagement goes too:
    // this one reports only what the element says from here on.
    sessionIdRef.current = crypto.randomUUID();
    lastPositionsRef.current.delete(nowPlaying.id);

    // Leaving this track closes its open segment, whichever case loaded it.
    // The element may already be playing the next track by then (a tap sets
    // the new src before this runs), so the next segment starts counting
    // here: the next track's own `play` event may have fired already, and it
    // only sets a start time that is still empty.
    const flushSegment = () => {
      sendPlay(nowPlaying);
      if (!audio.paused) playStartRef.current ??= Date.now();
    };

    // Two cases handle src/play:
    //   1) User clicked → playTrack action already set src + called play() synchronously
    //      (preserves mobile user-gesture token). Detect via the track-id stamp
    //      playTrack writes onto `audio.dataset.trackId` and skip.
    //   2) Persisted nowPlaying restored on reload → no user gesture, can't auto-play.
    //      Just set src and seek to saved position; user has to click to start.
    //
    // Identity comparison — not URL. A previous revision compared
    // `audio.src === new URL(withAppContext(nowPlaying.src)).href`, which
    // ping-ponged marked vs unmarked forms on cross-track transitions and
    // spawned a request/play-pause loop. `track.id` is the actual invariant
    // we want to test; the URL is just plumbing.
    if (audio.dataset.trackId === nowPlaying.id) {
      // Click path already handled src and play.
      return flushSegment;
    }

    let cancelled = false;
    const savedPos = useStore.getState().positions[nowPlaying.id] ?? 0;
    const isRestore = isInitialRestore.current;
    isInitialRestore.current = false;

    setHasError(false);

    audio.src = withAppContext(nowPlaying.src);
    // MUST match the stamp in `playerSlice.playTrack` — both writers, one
    // invariant. Without this, a rehydration-restore src assignment would
    // leave `dataset.trackId` from a previous track and the next click-
    // path stamp would still overwrite correctly, but any effect re-run
    // between the two writes would spuriously reload the src.
    audio.dataset.trackId = nowPlaying.id;
    audio.load();
    // `load()` stops the element with no `pause` event, so nothing is being
    // listened to until its next `play` event starts a segment.
    playStartRef.current = null;

    const seekWhenReady = () => {
      if (cancelled) return;
      if (savedPos > 0) audio.currentTime = savedPos;
    };

    if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      seekWhenReady();
    } else {
      audio.addEventListener("canplay", seekWhenReady, { once: true });
    }

    // Non-restore path (e.g. programmatic loadTrack without user gesture):
    // gated resume — mobile may still reject for gesture reasons; the
    // action's catch resets isPlaying/hasError.
    if (!isRestore) {
      useStore.getState().resumePlayback();
    }

    return () => {
      cancelled = true;
      audio.removeEventListener("canplay", seekWhenReady);
      flushSegment();
    };
  }, [nowPlaying, sendPlay, setHasError, audioRef]);

  // Bridge: lets external components drive playback via the store's isPlaying flag.
  // If audio.play() rejects, reset the flag and surface the error so the retry
  // toast appears — otherwise the UI shows "playing" while the audio is paused.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!isPlaying && !audio.paused) audio.pause();
    else if (isPlaying && audio.paused)
      // Gated like every resume. No feedback loop when blocked: the action
      // sets isPlaying back to false, element stays paused, store and
      // element agree, and this effect's next run (isPlaying=false, paused)
      // takes neither branch.
      useStore.getState().resumePlayback();
  }, [isPlaying, audioRef]);

  useEffect(() => {
    if (!nowPlaying || !("mediaSession" in navigator)) return;

    // Build multiple artwork sizes so Android / iOS pick the best one for the
    // lock-screen player. `nowPlaying.artwork` is a base path like "sets/002";
    // the optimize-images script emits 640/1080/1920 variants in WebP and AVIF.
    // We use WebP because Media Session image decoders don't always support AVIF.
    // Fallback uses the square PWA icons — lock-screen players expect square
    // artwork and would distort the 1200×630 og-image otherwise.
    const origin = window.location.origin;
    const artworkBase = nowPlaying.artwork ? `${origin}/images/${nowPlaying.artwork}` : null;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: nowPlaying.title,
      artist: nowPlaying.artist,
      artwork: artworkBase
        ? [
            { src: `${artworkBase}-640.webp`, sizes: "640x640", type: "image/webp" },
            { src: `${artworkBase}-1080.webp`, sizes: "1080x1080", type: "image/webp" },
          ]
        : [
            { src: `${origin}/icon-192.png`, sizes: "192x192", type: "image/png" },
            { src: `${origin}/icon-512.png`, sizes: "512x512", type: "image/png" },
          ],
    });

    navigator.mediaSession.setActionHandler("play", () => {
      // Lock-screen resume — the most likely real-world offline resume on
      // mobile. Gated like every other resume path.
      useStore.getState().resumePlayback();
      // Blocked: pin the lock-screen UI to "paused" explicitly rather than
      // trusting the UA to infer it from the untouched element. The blocked
      // branch of resumePlayback is synchronous, so reading the reason here
      // is race-free; the success path never reaches this state.
      if (useStore.getState().playbackBlockedReason) {
        navigator.mediaSession.playbackState = "paused";
      }
    });
    navigator.mediaSession.setActionHandler("pause", () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    });
    navigator.mediaSession.setActionHandler("seekto", (details) => {
      if (details.seekTime !== undefined && audioRef.current) {
        audioRef.current.currentTime = details.seekTime;
      }
    });
    navigator.mediaSession.setActionHandler("previoustrack", () => {
      const state = useStore.getState();
      const { prev } = getAdjacentSets(state.catalogueSets, state.nowPlaying?.id);
      if (prev) state.playTrack(prev);
    });
    navigator.mediaSession.setActionHandler("nexttrack", () => {
      const state = useStore.getState();
      const { next } = getAdjacentSets(state.catalogueSets, state.nowPlaying?.id);
      if (next) state.playTrack(next);
    });
  }, [nowPlaying, setIsPlaying, audioRef]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || loading) return;
    if (useStore.getState().isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      useStore.getState().resumePlayback();
    }
  }, [loading, audioRef, setIsPlaying]);

  // seek sets audio position only; PlayerSeeker picks up the change via the 'seeked' event
  const seek = useCallback(
    (time: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = time;
    },
    [audioRef],
  );

  const audioProps: AudioProps = {
    onPlay: () => {
      playStartRef.current ??= Date.now();
      setIsPlaying(true);
      setLoading(false);
      setHasError(false);
    },
    onPause: () => {
      sendPlay(nowPlaying);
      setIsPlaying(false);
      if (nowPlaying)
        setLastPosition(nowPlaying.id, Math.floor(audioRef.current?.currentTime ?? 0));
    },
    onLoadStart: () => setLoading(true),
    onCanPlay: () => setLoading(false),
    onError: () => {
      setLoading(false);
      setHasError(true);
      setIsPlaying(false);
    },
    onEnded: () => {
      sendPlay(nowPlaying);
      setIsPlaying(false);
      if (nowPlaying) setLastPosition(nowPlaying.id, 0);
      const { next: nextSet } = getAdjacentSets(useStore.getState().catalogueSets, nowPlaying?.id);
      if (nextSet) playTrack(nextSet);
    },
  };

  return { loading, hasError, togglePlay, seek, audioProps };
}
