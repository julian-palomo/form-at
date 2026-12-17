import { events, type Event } from "@form-at/data/events";
import { createFileRoute } from "@tanstack/react-router";
import { type DoorSummary, readDoorSummary, setDoorPrice } from "~/data/door-sales";
import { type AccessEnv, identifyAccessRequest } from "~/utils/accessIdentity";
import { type RoleEnv, roleFor } from "~/utils/accessRole";
import { noDoorNight, pickDoorNight } from "~/utils/doorNight";

// Sets the door price on admin /door. It can change at any time: each sale
// stores the price it was made at, so expected cash stays right for the sales
// before the change. Mutates data, so it verifies the Access identity first
// and records its email as `updated_by`. Works on the door night
// (utils/doorNight.ts); the first price set for a night creates its row.

type DoorPriceEnv = AccessEnv & RoleEnv & { DB?: D1Database };

export type DoorPriceResponseBody = { summary: DoorSummary };

/** £100, well above any door price; a typo like 12000 for £12 is refused. */
const MAX_PRICE_PENCE = 10_000;

function parsePricePence(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const price = (raw as Record<string, unknown>).pricePence;
  if (typeof price !== "number" || !Number.isInteger(price)) return null;
  if (price < 1 || price > MAX_PRICE_PENCE) return null;
  return price;
}

export async function handleDoorPrice(
  request: Request,
  env: DoorPriceEnv | undefined,
  now: number,
  calendar: Event[] = events,
): Promise<Response> {
  const identity = await identifyAccessRequest(request, env);
  if (!identity) return new Response(null, { status: 401 });
  // Only the collective sets the price; a door-only person gets the same
  // plain 404 server.ts answers on this path.
  if (roleFor(identity.email, env?.ADMIN_EMAILS) !== "admin") {
    return new Response(null, { status: 404 });
  }

  let pricePence: number | null;
  try {
    pricePence = parsePricePence(await request.json());
  } catch {
    pricePence = null;
  }
  if (pricePence == null) return new Response(null, { status: 400 });

  const night = pickDoorNight(new Date(now), calendar);
  if (!night) return noDoorNight();

  const db = env?.DB;
  if (!db) return new Response(null, { status: 503 });

  await setDoorPrice(db, { eventId: night.id, pricePence, by: identity.email, now });

  const summary = await readDoorSummary(db, night.id);
  if (!summary) return new Response(null, { status: 503 });
  const body: DoorPriceResponseBody = { summary };
  return Response.json(body);
}

export const Route = createFileRoute("/api/tickets/door-price")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        const cf = (context as unknown as Record<string, unknown>).cloudflare as
          | { env: DoorPriceEnv }
          | undefined;
        return handleDoorPrice(request, cf?.env, Date.now());
      },
    },
  },
});
