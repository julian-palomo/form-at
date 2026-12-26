// Cloudflare's own cache, on no other platform and missing from the DOM's types.
const sharedCache = () => (globalThis.caches as { default?: Cache } | undefined)?.default;

/**
 * An answer shared by everyone asking for `key` within `seconds`, so more
 * visitors don't mean more reads. Each Cloudflare location keeps its own copy,
 * and requests arriving together at an empty one each read. A read that throws
 * is not kept. Outside Cloudflare it always reads.
 */
export async function sharedRead(
  key: URL,
  seconds: number,
  read: () => Promise<unknown>,
): Promise<Response> {
  const cache = sharedCache();
  const request = new Request(key);
  const kept = await cache?.match(request).catch(() => undefined);
  const body = kept ? await kept.text() : JSON.stringify(await read());
  if (cache && !kept) {
    const copy = new Response(body, { headers: { "Cache-Control": `max-age=${seconds}` } });
    await cache.put(request, copy).catch(() => {});
  }
  // The browser asks again each time: only the shared copy decides the age.
  return new Response(body, {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
