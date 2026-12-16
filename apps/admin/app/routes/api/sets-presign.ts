import { generateUploadVersion, isValidSetId } from "@form-at/data/r2Keys";
import { createFileRoute } from "@tanstack/react-router";
import { roleFor } from "~/utils/accessRole";
import {
  type R2Credentials,
  type SetR2Keys,
  deriveSetR2Keys,
  presignSetUploadUrl,
} from "~/utils/r2Sets";
import { extractAccessToken, verifyAccessJwt } from "~/utils/verifyAccessJwt";

// Access-gated, reusing send-push.ts's exact 3-line pattern rather than a new
// gating mechanism. Presigns 3
// direct-to-R2 PUT URLs after checking id uniqueness — the actual
// race-proof guarantee is the `sets.id` PRIMARY KEY constraint at the
// create step's INSERT, not this check; this is a UX-friendly early signal
// so an admin gets a fast 409 before doing any uploading, not the whole
// safety story.

const AUDIO_EXTS = ["mp3"] as const;
const ARTWORK_EXTS = ["jpg", "jpeg", "png"] as const;

type PresignBody = {
  id: string;
  audioExt: (typeof AUDIO_EXTS)[number];
  artworkExt: (typeof ARTWORK_EXTS)[number];
};

// Exported for unit tests — same "export pure logic" convention as
// send-push.ts's validate().
export function validate(raw: unknown): PresignBody | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.id !== "string" || !isValidSetId(r.id)) return null;
  if (typeof r.audioExt !== "string" || !(AUDIO_EXTS as readonly string[]).includes(r.audioExt)) {
    return null;
  }
  if (
    typeof r.artworkExt !== "string" ||
    !(ARTWORK_EXTS as readonly string[]).includes(r.artworkExt)
  ) {
    return null;
  }

  return {
    id: r.id,
    audioExt: r.audioExt as (typeof AUDIO_EXTS)[number],
    artworkExt: r.artworkExt as (typeof ARTWORK_EXTS)[number],
  };
}

type PresignResponseBody = {
  /** This upload's version folder; the client sends it back to create. */
  version: string;
  audioUploadUrl: string;
  artworkUploadUrl: string;
  peaksUploadUrl: string;
  finePeaksUploadUrl: string;
  publicAudioUrl: string;
  publicArtworkUrl: string;
  publicPeaksUrl: string;
  publicFinePeaksUrl: string;
};

// Exported for unit tests — `createFileRoute`'s wrapping isn't unit-testable
// (same documented limitation as every other API route in this repo), so
// the id-uniqueness check + presign logic lives in a plain, directly-
// testable function instead of inline in the handler. Proves the id-already-
// exists → conflict path never reaches `presignSetUploadUrl` (real R2
// signing) at all, by construction (early return before that line) —
// verifiable with a fake D1 whose `.prepare` spy shows exactly one call.
export async function presignSetUpload(
  db: D1Database,
  creds: R2Credentials,
  body: PresignBody,
): Promise<
  | { outcome: "conflict" }
  | { outcome: "invalid" }
  | { outcome: "ok"; response: PresignResponseBody }
> {
  const existing = await db.prepare("SELECT 1 FROM sets WHERE id = ?").bind(body.id).first();
  if (existing) return { outcome: "conflict" };

  const version = generateUploadVersion();
  let keys: SetR2Keys;
  try {
    keys = deriveSetR2Keys(body.id, version, { audio: body.audioExt, artwork: body.artworkExt });
  } catch {
    return { outcome: "invalid" };
  }

  const [audioUploadUrl, artworkUploadUrl, peaksUploadUrl, finePeaksUploadUrl] = await Promise.all([
    presignSetUploadUrl(keys.audioKey, creds),
    presignSetUploadUrl(keys.artworkKey, creds),
    presignSetUploadUrl(keys.peaksKey, creds),
    presignSetUploadUrl(keys.finePeaksKey, creds),
  ]);

  return {
    outcome: "ok",
    response: {
      version,
      audioUploadUrl,
      artworkUploadUrl,
      peaksUploadUrl,
      finePeaksUploadUrl,
      publicAudioUrl: keys.publicAudioUrl,
      publicArtworkUrl: keys.publicArtworkUrl,
      publicPeaksUrl: keys.publicPeaksUrl,
      publicFinePeaksUrl: keys.publicFinePeaksUrl,
    },
  };
}

export const Route = createFileRoute("/api/sets-presign")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        const cf = (context as unknown as Record<string, unknown>).cloudflare as
          | {
              env: {
                DB: D1Database;
                CF_ACCESS_TEAM_DOMAIN?: string;
                CF_ACCESS_AUD?: string;
                ADMIN_EMAILS?: string;
                CF_ACCOUNT_ID?: string;
                R2_ACCESS_KEY_ID?: string;
                R2_SECRET_ACCESS_KEY?: string;
              };
            }
          | undefined;
        const env = cf?.env;

        // Verify the Access identity FIRST — before touching D1 or R2.
        const teamDomain = env?.CF_ACCESS_TEAM_DOMAIN;
        const aud = env?.CF_ACCESS_AUD;
        if (!teamDomain || !aud) return new Response(null, { status: 401 });
        const token = extractAccessToken(request);
        if (!token) return new Response(null, { status: 401 });
        const identity = await verifyAccessJwt(token, { teamDomain, aud });
        if (!identity) return new Response(null, { status: 401 });
        // Only the collective does this; a door-only person gets the same
        // plain 404 server.ts answers on this path.
        if (roleFor(identity.email, env?.ADMIN_EMAILS) !== "admin") {
          return new Response(null, { status: 404 });
        }

        let body: PresignBody | null;
        try {
          body = validate(await request.json());
        } catch {
          body = null;
        }
        if (!body) return new Response(null, { status: 400 });

        const db = env?.DB;
        // One Cloudflare account id, one name. `CF_ACCOUNT_ID` is a plain
        // [vars] entry in wrangler.toml, shared with the RUM analytics query —
        // it ships with every deploy rather than needing a secret to be set.
        // It is NOT a credential: the same value is published in every R2
        // endpoint URL (`https://<accountId>.r2.cloudflarestorage.com/...`, see
        // r2Sets.ts), so storing it as a secret would protect nothing and imply
        // otherwise. R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY stay secrets — those
        // genuinely are credentials.
        const accountId = env?.CF_ACCOUNT_ID;
        const accessKeyId = env?.R2_ACCESS_KEY_ID;
        const secretAccessKey = env?.R2_SECRET_ACCESS_KEY;
        if (!db || !accountId || !accessKeyId || !secretAccessKey) {
          return new Response(null, { status: 503 });
        }

        const result = await presignSetUpload(
          db,
          { accountId, accessKeyId, secretAccessKey },
          body,
        );
        if (result.outcome === "conflict") return new Response(null, { status: 409 });
        if (result.outcome === "invalid") return new Response(null, { status: 400 });
        return Response.json(result.response);
      },
    },
  },
});
