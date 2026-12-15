import { djs } from "@form-at/data/djs";
import { events } from "@form-at/data/events";
import { Button } from "@form-at/ui";
import { useState } from "react";
import type { SetWithPlayCount } from "~/data/sets-admin";

interface EditSetFormProps {
  set: SetWithPlayCount;
  onSaved: () => void;
  onCancel: () => void;
}

const inputClass =
  "w-full bg-black border border-grey/30 px-2 py-1 text-white font-mono text-sm focus:border-gold outline-none";

// Metadata-only by design: title/artist/date/djId/eventId/description/duration.
// File replacement is deliberately absent, not unbuilt UI — a same-id file
// swap is invisible to reconcileFromIdb's catalogue-membership check, which
// is a real cache-invalidation problem. See docs/PWA_PROGRESS.md's PR6 entry.
//
// No venue field: it used to be free text, independent of both the DJ and
// the event, and was found disagreeing with the event's own venue on real
// data ("Find the red door, Glasgow" vs "Southside, Glasgow" for the same
// Form:at 002 night) — a fact typed twice always eventually drifts. A set's
// display location now comes from its linked event's `city`
// (`getCityForSet`, @form-at/data/events) via `eventId` below, not from
// anything typed on the set itself.
//
// The id field is shown but disabled rather than omitted: the admin should see
// which set they're editing without any way to touch the one field that is the
// R2 key path, the public URL, AND the analytics join key across plays/events.
// This disabled input is honest UI, not the guarantee — the real enforcement is
// server-side, where updateSet never includes `id` in its `SET` clause whatever
// the request body contains.
//
// Duration is disabled for the same "honest UI" reason, on a different basis:
// it's a property of the audio file, not editable metadata, and this form
// can't touch the audio (see the file-replacement note above). A typed value
// that doesn't match the real file breaks
// `maxListenedSecondsForDuration` (apps/web `~/utils/playTracking.ts`) —
// silently rejecting every full listen of the set (docs/TECH_DEBT.md item 28c).
// UploadSetForm can enforce a decoded-vs-typed match because it has the file
// right there; this form only has a remote URL, and fetching real audio into
// an admin session for a value that already came from a verified decode at
// upload time isn't worth the CSP surface it would need. If a duration is
// genuinely wrong, fix it via a fresh upload or a direct D1 statement, not
// here.
export function EditSetForm({ set, onSaved, onCancel }: EditSetFormProps) {
  const [title, setTitle] = useState(set.title);
  const [artist, setArtist] = useState(set.artist);
  const [date, setDate] = useState(set.date);
  const [djId, setDjId] = useState(set.djId ?? "");
  const [eventId, setEventId] = useState(set.eventId ?? "");
  const [description, setDescription] = useState(set.description ?? "");
  const duration = set.duration ?? "";

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = title.trim().length > 0 && artist.trim().length > 0 && date.trim().length > 0;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/sets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: set.id,
          title: title.trim(),
          artist: artist.trim(),
          date,
          djId: djId || undefined,
          eventId: eventId || undefined,
          description: description.trim() || undefined,
          duration: duration.trim() || undefined,
        }),
      });
      if (!response.ok) {
        setError(
          response.status === 404
            ? "this set no longer exists — someone else may have deleted it"
            : response.status === 401
              ? "not authorized"
              : "save failed — try again",
        );
        return;
      }
      onSaved();
    } catch {
      // Also what an expired Cloudflare Access session looks like from a
      // thrown fetch, not just a real connectivity problem — see
      // SendPushForm.tsx's catch block for the full reasoning; a reload
      // fixes both, and the two can't be told apart from here.
      setError("save failed — check your connection or reload the page, then try again");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border border-gold/40 p-4 space-y-3">
      <div>
        <label htmlFor={`edit-id-${set.id}`} className="block text-xs text-grey mb-1">
          id (not editable — it's the R2 key path, the public URL, and the analytics join key)
        </label>
        <input
          id={`edit-id-${set.id}`}
          value={set.id}
          disabled
          className={`${inputClass} opacity-50 cursor-not-allowed`}
        />
      </div>
      <div>
        <label htmlFor={`edit-title-${set.id}`} className="block text-xs text-grey mb-1">
          title
        </label>
        <input
          id={`edit-title-${set.id}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`edit-artist-${set.id}`} className="block text-xs text-grey mb-1">
          artist
        </label>
        <input
          id={`edit-artist-${set.id}`}
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`edit-date-${set.id}`} className="block text-xs text-grey mb-1">
          date
        </label>
        <input
          id={`edit-date-${set.id}`}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`edit-dj-${set.id}`} className="block text-xs text-grey mb-1">
          dj (optional — leave blank if the artist has no Form:at DJ profile yet)
        </label>
        <select
          id={`edit-dj-${set.id}`}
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
        <label htmlFor={`edit-event-${set.id}`} className="block text-xs text-grey mb-1">
          event (optional — leave blank for a standalone mix not tied to a Form:at night)
        </label>
        <select
          id={`edit-event-${set.id}`}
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
        <label htmlFor={`edit-description-${set.id}`} className="block text-xs text-grey mb-1">
          description (optional)
        </label>
        <textarea
          id={`edit-description-${set.id}`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`edit-duration-${set.id}`} className="block text-xs text-grey mb-1">
          duration (not editable — it's read from the audio file at upload, and this form can't
          change the audio)
        </label>
        <input
          id={`edit-duration-${set.id}`}
          value={duration}
          disabled
          className={`${inputClass} opacity-50 cursor-not-allowed`}
        />
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      <div className="flex gap-4">
        <Button
          variant="primary"
          onClick={handleSave}
          disabled={!canSubmit || saving}
          className={!canSubmit || saving ? "opacity-40 cursor-not-allowed" : undefined}
        >
          {saving ? "saving…" : "save"}
        </Button>
        <Button
          variant="secondary"
          onClick={onCancel}
          disabled={saving}
          className={saving ? "opacity-40 cursor-not-allowed" : undefined}
        >
          cancel
        </Button>
      </div>
      {!saving && (
        <p className="text-xs text-grey/70">
          shows up immediately on both /sets and this set's detail page — a browser tab already open
          on /sets needs a reload to see it.
        </p>
      )}
    </div>
  );
}
