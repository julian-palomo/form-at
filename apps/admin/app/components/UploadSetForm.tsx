import { djs } from "@form-at/data/djs";
import { events } from "@form-at/data/events";
import { isValidSetId } from "@form-at/data/r2Keys";
import { Button, Label, Modal } from "@form-at/ui";
import { type ChangeEvent, useEffect, useState } from "react";
import { fmtBytes, fmtSetDuration, parseSetDuration } from "~/utils/fmt";
import { slugifySetId } from "~/utils/slugifySetId";
import { uploadWithProgress } from "~/utils/uploadWithProgress";
import {
  FINE_PEAKS_DURATION_TOLERANCE_SECONDS,
  readAudioDuration,
  readFinePeaksFile,
  readMp3Encoding,
  validateArtworkFile,
  validatePeaksFile,
} from "~/utils/validateUpload";

const NOT_CBR_WARNING =
  "this mp3 isn't marked constant bitrate (cbr), so the instagram story video can't clip it. master-set process writes cbr. you can still upload it.";

interface UploadSetFormProps {
  onCreated: () => void;
}

type FileKey = "audio" | "artwork" | "peaks" | "finePeaks";
type Progress = Record<FileKey, number>;

const inputClass =
  "w-full bg-black border border-grey/30 px-2 py-1 text-white font-mono text-sm focus:border-gold outline-none";

function getExt(filename: string): string {
  return filename.split(".").pop()?.toLowerCase() ?? "";
}

const ZERO_PROGRESS: Progress = { audio: 0, artwork: 0, peaks: 0, finePeaks: 0 };

// The signal-tracking ceiling in ~/utils/playTracking.ts (apps/web) trusts
// this stored string as the real length of the set — a typed value the admin
// overwrote to something shorter than the actual audio makes every full
// listen of that set look like it exceeds the ceiling and get silently
// rejected (docs/TECH_DEBT.md item 28c). A few seconds covers whole-second
// rounding between the decoded float and the typed M:SS/H:MM:SS string, not
// a wrong number.
const DURATION_MISMATCH_TOLERANCE_SECONDS = 3;

// Mirrors SendPushForm.tsx's double-submit protection exactly, deliberately
// rather than inventing a different interaction for this form: a
// hard confirm-modal second step, a `uploading` boolean that disables (and
// once true, entirely replaces) the confirm/cancel buttons, and error/result
// state that persists rather than being silently discarded. The one
// addition: per-file + overall upload progress (weighted by byte size),
// necessary here in a way it wasn't for a text-only push notification —
// `fetch()` has no upload-progress API, so this is all XMLHttpRequest
// underneath (see uploadWithProgress.ts).
export function UploadSetForm({ onCreated }: UploadSetFormProps) {
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [date, setDate] = useState("");
  // Foreign keys, not free text — see MusicSet.djId/eventId's own comments
  // (packages/data/src/sets.ts) for why: matching `artist` back to a DJ id
  // is fragile (slugify("t.i.l.") produces "t-i-l", not the real id "til"),
  // and a set's own free-text venue already disagreed with its event's
  // venue on real data. Both genuinely optional: not every artist has a
  // Form:at DJ profile (a guest with no page yet), so requiring djId would
  // make their set impossible to upload without adding them to djs.ts and
  // deploying first — exactly the deploy-to-upload coupling this feature
  // exists to avoid. Empty string means "no dj"/"no event" for both.
  // optional).
  const [djId, setDjId] = useState("");
  const [eventId, setEventId] = useState("");
  const [description, setDescription] = useState("");

  const [id, setId] = useState("");
  const [idTouched, setIdTouched] = useState(false);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [artworkFile, setArtworkFile] = useState<File | null>(null);
  const [peaksFile, setPeaksFile] = useState<File | null>(null);
  const [finePeaksFile, setFinePeaksFile] = useState<File | null>(null);
  // The length the fine-peaks file covers, by its own value count.
  const [finePeaksSeconds, setFinePeaksSeconds] = useState<number | null>(null);

  const [duration, setDuration] = useState("");
  const [durationTouched, setDurationTouched] = useState(false);
  // Ground truth from the actual file, independent of what's displayed in
  // the (editable) duration field — see DURATION_MISMATCH_TOLERANCE_SECONDS.
  const [decodedDurationSeconds, setDecodedDurationSeconds] = useState<number | null>(null);

  const [audioError, setAudioError] = useState<string | null>(null);
  // A warning, not an error: canSubmit ignores it.
  const [audioWarning, setAudioWarning] = useState<string | null>(null);
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [peaksError, setPeaksError] = useState<string | null>(null);
  const [finePeaksError, setFinePeaksError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<Progress>(ZERO_PROGRESS);
  const [currentFile, setCurrentFile] = useState<FileKey | null>(null);
  const [result, setResult] = useState<{ id: string; artist: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Auto-slugged default matching the real `set-{eventSeq}-{artistSlug}`
  // convention — stops recomputing the instant the admin types into the id
  // field directly, since it stays editable regardless.
  useEffect(() => {
    if (!idTouched && title.trim() && artist.trim()) {
      setId(slugifySetId(title, artist));
    }
  }, [title, artist, idTouched]);

  // Orphan-R2-object mitigation: most orphans come from an admin thinking the
  // tab hung and closing it mid-upload, not from a genuine create failure — so
  // warn before that can happen.
  useEffect(() => {
    if (!uploading) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [uploading]);

  const handleAudioChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setAudioFile(file);
    setAudioError(null);
    setAudioWarning(null);
    setDecodedDurationSeconds(null);
    if (!file) return;
    void readMp3Encoding(file).then(
      (encoding) => {
        if (encoding !== "cbr") setAudioWarning(NOT_CBR_WARNING);
      },
      // An unreadable file is the duration read's to report, below.
      () => {},
    );
    try {
      // Cheap — <audio preload="metadata"> reads only the header, not a
      // full decode. Doubles as this file's validity check: an unplayable
      // file never fires `loadedmetadata`.
      const seconds = await readAudioDuration(file);
      setDecodedDurationSeconds(seconds);
      if (!durationTouched) setDuration(fmtSetDuration(seconds));
    } catch (err) {
      // Failing to fire `loadedmetadata` means the browser couldn't read the
      // file, not that the file is bad — a CSP block on the blob: load looks
      // identical from here otherwise (see validateUpload.ts). Distinguish
      // it explicitly rather than sending an admin to inspect a perfectly
      // valid mp3. Both messages avoid suggesting "type the duration in
      // instead" as a fix — canSubmit still gates on !audioError below, and
      // deliberately keeps doing so even for the CSP case: not knowing the
      // duration is not knowing it, whatever the cause, and a typed-in
      // number the catalogue can't verify against the audio is worse than a
      // blocked upload. The CSP path is fixed, so this should stay rare.
      setAudioError(
        err instanceof Error && err.message === "AUDIO_BLOCKED_BY_CSP"
          ? "the browser blocked reading this file (security policy) — that's an app bug, not a problem with your file. report it."
          : "couldn't read this file's audio metadata — that doesn't necessarily mean it's invalid. try re-selecting it, or confirm it plays in another app.",
      );
    }
  };

  const handleArtworkChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setArtworkFile(file);
    setArtworkError(null);
    if (!file) return;
    const ok = await validateArtworkFile(file);
    if (!ok) setArtworkError("could not decode this as an image");
  };

  const handlePeaksChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setPeaksFile(file);
    setPeaksError(null);
    if (!file) return;
    const ok = await validatePeaksFile(file);
    if (!ok)
      setPeaksError("doesn't look like a valid peaks.json (expected { peaks: [1000 numbers] })");
  };

  const handleFinePeaksChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setFinePeaksFile(file);
    setFinePeaksError(null);
    setFinePeaksSeconds(null);
    if (!file) return;
    const read = await readFinePeaksFile(file);
    if (read.ok) setFinePeaksSeconds(read.seconds);
    else
      setFinePeaksError(
        `doesn't look like a peaks-fine.bin from the peaks script (${read.reason})`,
      );
  };

  // Only meaningful once the file's been decoded — an admin who overwrites
  // the auto-filled field with a shorter number would otherwise ship a
  // duration the real audio can't back up (see
  // DURATION_MISMATCH_TOLERANCE_SECONDS above).
  const typedDurationSeconds = duration.trim() ? parseSetDuration(duration.trim()) : undefined;
  const durationMismatch =
    decodedDurationSeconds !== null &&
    typedDurationSeconds !== undefined &&
    Math.abs(typedDurationSeconds - decodedDurationSeconds) > DURATION_MISMATCH_TOLERANCE_SECONDS;

  // A fine-peaks file generated from a different MP3 would draw another
  // set's waveform in the Story picker, with nothing else to notice it.
  const finePeaksMismatch =
    decodedDurationSeconds !== null &&
    finePeaksSeconds !== null &&
    Math.abs(finePeaksSeconds - decodedDurationSeconds) > FINE_PEAKS_DURATION_TOLERANCE_SECONDS;

  const canSubmit =
    title.trim().length > 0 &&
    artist.trim().length > 0 &&
    date.trim().length > 0 &&
    isValidSetId(id) &&
    !!audioFile &&
    !audioError &&
    !!artworkFile &&
    !artworkError &&
    !!peaksFile &&
    !peaksError &&
    !!finePeaksFile &&
    !finePeaksError &&
    !finePeaksMismatch &&
    !durationMismatch;

  const handleOpenConfirm = () => {
    setResult(null);
    setError(null);
    setConfirmOpen(true);
  };

  const resetForm = () => {
    setTitle("");
    setArtist("");
    setDate("");
    setDjId("");
    setEventId("");
    setDescription("");
    setId("");
    setIdTouched(false);
    setAudioFile(null);
    setArtworkFile(null);
    setPeaksFile(null);
    setFinePeaksFile(null);
    setFinePeaksSeconds(null);
    setDuration("");
    setDurationTouched(false);
    setDecodedDurationSeconds(null);
    setAudioError(null);
    setAudioWarning(null);
    setArtworkError(null);
    setPeaksError(null);
    setFinePeaksError(null);
    setResult(null);
    setError(null);
  };

  const handleConfirmUpload = async () => {
    if (!audioFile || !artworkFile || !peaksFile || !finePeaksFile) return;
    setUploading(true);
    setError(null);
    setProgress(ZERO_PROGRESS);

    try {
      const audioExt = getExt(audioFile.name);
      const artworkExt = getExt(artworkFile.name);

      const presignResponse = await fetch("/api/sets-presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, audioExt, artworkExt }),
      });
      if (!presignResponse.ok) {
        setError(
          presignResponse.status === 409
            ? "this id is already taken — edit it and try again"
            : presignResponse.status === 401
              ? "not authorized"
              : "could not start the upload",
        );
        return;
      }
      const presign = (await presignResponse.json()) as {
        version: string;
        audioUploadUrl: string;
        artworkUploadUrl: string;
        peaksUploadUrl: string;
        finePeaksUploadUrl: string;
      };

      setCurrentFile("audio");
      await uploadWithProgress(presign.audioUploadUrl, await audioFile.arrayBuffer(), (loaded) => {
        setProgress((p) => ({ ...p, audio: loaded }));
      });

      setCurrentFile("artwork");
      await uploadWithProgress(
        presign.artworkUploadUrl,
        await artworkFile.arrayBuffer(),
        (loaded) => {
          setProgress((p) => ({ ...p, artwork: loaded }));
        },
      );

      setCurrentFile("peaks");
      await uploadWithProgress(presign.peaksUploadUrl, await peaksFile.arrayBuffer(), (loaded) => {
        setProgress((p) => ({ ...p, peaks: loaded }));
      });

      setCurrentFile("finePeaks");
      await uploadWithProgress(
        presign.finePeaksUploadUrl,
        await finePeaksFile.arrayBuffer(),
        (loaded) => {
          setProgress((p) => ({ ...p, finePeaks: loaded }));
        },
      );

      const createResponse = await fetch("/api/sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          title: title.trim(),
          artist: artist.trim(),
          date,
          djId: djId || undefined,
          eventId: eventId || undefined,
          description: description.trim() || undefined,
          duration: duration.trim() || undefined,
          sizeBytes: audioFile.size,
          audioExt,
          artworkExt,
          // The folder the four files just went to; create rebuilds the
          // public URLs from it rather than trusting URLs from the client.
          version: presign.version,
        }),
      });
      if (!createResponse.ok) {
        setError(
          createResponse.status === 409
            ? "this id is already taken — edit it and try again"
            : createResponse.status === 422
              ? "the uploaded files couldn't be found on R2 — try uploading again"
              : "upload finished but saving the set failed — try again",
        );
        return;
      }

      setResult({ id, artist: artist.trim() });
      setConfirmOpen(false);
      onCreated();
    } catch {
      // Also what an expired Cloudflare Access session looks like from a
      // thrown fetch, not just a real connectivity problem — see
      // SendPushForm.tsx's catch block for the full reasoning; a reload
      // fixes both, and the two can't be told apart from here.
      setError("upload failed — check your connection or reload the page, then try again");
    } finally {
      setUploading(false);
      setCurrentFile(null);
    }
  };

  const totalBytes =
    (audioFile?.size ?? 0) +
    (artworkFile?.size ?? 0) +
    (peaksFile?.size ?? 0) +
    (finePeaksFile?.size ?? 0);
  const loadedBytes = progress.audio + progress.artwork + progress.peaks + progress.finePeaks;
  const uploadingLabel = currentFile === "finePeaks" ? "fine peaks" : currentFile;
  const overallPercent = totalBytes > 0 ? Math.floor((loadedBytes / totalBytes) * 100) : 0;

  if (result) {
    return (
      <div className="space-y-4 border border-grey/30 p-4">
        <Label className="text-grey tracking-widest">{"// upload_complete"}</Label>
        <p className="t-body text-white">
          '<span className="text-gold">{result.id}</span>' created.
        </p>
        {/* Stated plainly here, not just in docs — the admin has no other way
            to know these three things. */}
        <ul className="space-y-2 text-sm text-grey list-disc list-inside">
          <li>
            live now — visible on the next full load of <code>/sets</code> (a tab already open on
            that page needs a reload to see it).
          </li>
          <li>
            artwork renders as the plain original for now, not a responsive variant — that lands in
            a follow-up PR. The social share banner needs the next deploy to appear.
          </li>
          <li>
            shows up on {result.artist}'s DJ page immediately — same "next full load" caveat as
            above, no deploy needed.
          </li>
        </ul>
        <Button variant="secondary" onClick={resetForm}>
          upload another
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border border-grey/30 p-4 space-y-3">
        <Label className="text-grey tracking-widest">{"// upload_set"}</Label>
        <div>
          <label htmlFor="set-title" className="block text-xs text-grey mb-1">
            title
          </label>
          <input
            id="set-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="set-artist" className="block text-xs text-grey mb-1">
            artist
          </label>
          <input
            id="set-artist"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="set-date" className="block text-xs text-grey mb-1">
            date
          </label>
          <input
            id="set-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="set-dj" className="block text-xs text-grey mb-1">
            dj (optional — leave blank if the artist has no Form:at DJ profile yet)
          </label>
          <select
            id="set-dj"
            value={djId}
            onChange={(e) => setDjId(e.target.value)}
            className={inputClass}
          >
            <option value="">— no dj —</option>
            {djs.map((dj) => (
              <option key={dj.id} value={dj.id}>
                {dj.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="set-event" className="block text-xs text-grey mb-1">
            event (optional — leave blank for a standalone mix not tied to a Form:at night)
          </label>
          <select
            id="set-event"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            className={inputClass}
          >
            <option value="">— no event —</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title} · {event.date}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="set-description" className="block text-xs text-grey mb-1">
            description (optional)
          </label>
          <textarea
            id="set-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="set-id" className="block text-xs text-grey mb-1">
            id
          </label>
          <input
            id="set-id"
            value={id}
            onChange={(e) => {
              setIdTouched(true);
              setId(e.target.value);
            }}
            className={inputClass}
          />
          {id.length > 0 && !isValidSetId(id) && (
            <p className="text-xs text-red-400 mt-1">
              lowercase letters, numbers, and single hyphens only
            </p>
          )}
        </div>
        <div>
          <label htmlFor="set-duration" className="block text-xs text-grey mb-1">
            duration
          </label>
          <input
            id="set-duration"
            value={duration}
            onChange={(e) => {
              setDurationTouched(true);
              setDuration(e.target.value);
            }}
            placeholder="auto-filled from the audio file"
            className={inputClass}
          />
          {durationMismatch && (
            <p className="text-xs text-red-400 mt-1">
              this doesn't match the audio file's real length (
              {fmtSetDuration(decodedDurationSeconds ?? 0)}) — the ceiling for counting a play
              relies on this being accurate. fix it or clear it to use the auto-filled value.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="set-audio" className="block text-xs text-grey mb-1">
            audio (mp3){audioFile && ` · ${fmtBytes(audioFile.size)}`}
          </label>
          <input
            id="set-audio"
            type="file"
            accept="audio/mpeg,.mp3"
            onChange={handleAudioChange}
            className={inputClass}
          />
          {audioError && <p className="text-xs text-red-400 mt-1">{audioError}</p>}
          {audioWarning && <p className="text-xs text-gold mt-1">{audioWarning}</p>}
        </div>
        <div>
          <label htmlFor="set-artwork" className="block text-xs text-grey mb-1">
            artwork (jpg/png){artworkFile && ` · ${fmtBytes(artworkFile.size)}`}
          </label>
          <input
            id="set-artwork"
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            onChange={handleArtworkChange}
            className={inputClass}
          />
          {artworkError && <p className="text-xs text-red-400 mt-1">{artworkError}</p>}
        </div>
        <div>
          <label htmlFor="set-peaks" className="block text-xs text-grey mb-1">
            peaks (json){peaksFile && ` · ${fmtBytes(peaksFile.size)}`}
          </label>
          <input
            id="set-peaks"
            type="file"
            accept="application/json,.json"
            onChange={handlePeaksChange}
            className={inputClass}
          />
          {peaksError && <p className="text-xs text-red-400 mt-1">{peaksError}</p>}
        </div>
        <div>
          <label htmlFor="set-fine-peaks" className="block text-xs text-grey mb-1">
            fine peaks (peaks-fine.bin){finePeaksFile && ` · ${fmtBytes(finePeaksFile.size)}`}
          </label>
          <input
            id="set-fine-peaks"
            type="file"
            accept=".bin,application/octet-stream"
            onChange={handleFinePeaksChange}
            className={inputClass}
          />
          {finePeaksError && <p className="text-xs text-red-400 mt-1">{finePeaksError}</p>}
          {finePeaksMismatch && (
            <p className="text-xs text-red-400 mt-1">
              this covers {fmtSetDuration(finePeaksSeconds ?? 0)}, the audio runs{" "}
              {fmtSetDuration(decodedDurationSeconds ?? 0)} — it was generated from a different
              file. re-run the peaks script on this mp3.
            </p>
          )}
        </div>
      </div>

      <Button
        variant="primary"
        onClick={handleOpenConfirm}
        disabled={!canSubmit}
        className={!canSubmit ? "opacity-40 cursor-not-allowed" : undefined}
      >
        upload
      </Button>

      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!uploading) setConfirmOpen(false);
        }}
        title={<Label className="text-grey">confirm upload</Label>}
        ariaLabel="Confirm set upload"
      >
        <div className="space-y-3">
          {uploading ? (
            <div className="space-y-2">
              <p className="text-sm text-grey">
                uploading {uploadingLabel} · {overallPercent}% overall
              </p>
              <div className="h-2 bg-grey/20">
                <div
                  className="h-2 bg-gold transition-[width]"
                  style={{ width: `${overallPercent}%` }}
                />
              </div>
            </div>
          ) : (
            <>
              <p className="t-body sm:t-body-md text-grey">
                Upload <span className="text-white">{title}</span> by{" "}
                <span className="text-white">{artist}</span> as{" "}
                <span className="text-white">'{id}'</span>?
              </p>
              <p className="text-xs text-grey/70">
                {audioFile && fmtBytes(audioFile.size)} audio +{" "}
                {artworkFile && fmtBytes(artworkFile.size)} artwork +{" "}
                {peaksFile && fmtBytes(peaksFile.size)} peaks +{" "}
                {finePeaksFile && fmtBytes(finePeaksFile.size)} fine peaks
              </p>
              {error && <p className="text-xs text-red-400">{error}</p>}
              <div className="flex gap-4">
                <Button variant="primary" onClick={handleConfirmUpload}>
                  confirm upload
                </Button>
                <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
                  cancel
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
