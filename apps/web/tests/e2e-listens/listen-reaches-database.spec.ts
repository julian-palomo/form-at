import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { gotoAndHydrate, silentWav } from "../e2e/_helpers";
import { FAILING_PATH, LISTENS_PATH } from "./paths";

// The phone's code and the server's, together: the page plays a set, its
// reports go over HTTP to the real `/api/collect` handler, and the test reads
// the row from the SQLite database behind it. No answer is made up here.

type ListenRow = { id: string; set_id: string; listened_seconds: number; seq: number };

const rows = async (request: APIRequestContext): Promise<ListenRow[]> =>
  (await (await request.get(LISTENS_PATH)).json()) as ListenRow[];

/** The rows this test's listen could be: not there when the test began. */
async function newRows(request: APIRequestContext, before: Set<string>): Promise<ListenRow[]> {
  return (await rows(request)).filter((row) => !before.has(row.id));
}

const setFailing = (request: APIRequestContext, on: boolean) =>
  request.post(FAILING_PATH, { data: { on } });

/** Plays the first set until the audio has passed `seconds`, and returns its id. */
async function playFirstSet(page: Page, seconds: number): Promise<string> {
  await page.getByRole("button", { name: "Play set", exact: true }).first().click();
  const audio = page.locator("audio");
  await expect
    .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 20_000 })
    .toBeGreaterThan(seconds);
  const setId = await audio.evaluate((a: HTMLAudioElement) => a.dataset.trackId);
  if (!setId) throw new Error("the audio element names no set");
  return setId;
}

// Hydration, 20 seconds of real playback and the polls don't fit the default 30.
test.setTimeout(90_000);

test.beforeEach(async ({ context }) => {
  // On the context: the second test opens a second page.
  await context.route(/\.mp3(\?.*)?$/i, (route) =>
    route.fulfill({ status: 200, contentType: "audio/wav", body: silentWav(30) }),
  );
});

test.afterEach(async ({ request }) => {
  // A retry must never start with the server still failing.
  await setFailing(request, false);
});

test("a set played is a row in the database, and still that one row after its page closes", async ({
  page,
  request,
}) => {
  const before = new Set((await rows(request)).map((row) => row.id));
  await gotoAndHydrate(page, "/sets");
  const setId = await playFirstSet(page, 5);

  // The first report leaves from 3 seconds, while the set still plays.
  await expect.poll(() => newRows(request, before), { timeout: 10_000 }).toHaveLength(1);
  const [whilePlaying] = await newRows(request, before);
  if (!whilePlaying) throw new Error("no row while playing");
  expect(whilePlaying.set_id).toBe(setId);
  expect(whilePlaying.listened_seconds).toBeGreaterThanOrEqual(3);
  expect(whilePlaying.seq).toBeGreaterThanOrEqual(1);

  await page.close();

  // What the page wrote as it closed may not leave the device: that loss is
  // known, so this asks only that closing adds no second row and takes
  // nothing away. Time for a closing request to arrive, then one read.
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  const after = await newRows(request, before);
  expect(after[0]?.listened_seconds).toBeGreaterThanOrEqual(whilePlaying.listened_seconds);
  expect(after).toHaveLength(1);
  expect(after[0]?.id).toBe(whilePlaying.id);
  test.info().annotations.push({
    type: "seconds before and after closing",
    description: `${whilePlaying.listened_seconds} and ${after[0]?.listened_seconds}`,
  });
});

test("a listen the server couldn't store is stored once after the app is opened again", async ({
  page,
  context,
  request,
}) => {
  const before = new Set((await rows(request)).map((row) => row.id));
  await setFailing(request, true);
  await gotoAndHydrate(page, "/sets");
  const refused = page.waitForResponse(
    (response) => response.url().endsWith("/api/collect") && response.status() === 503,
  );
  const setId = await playFirstSet(page, 5);
  // The page did send, and the server did fail.
  await refused;
  await page.getByRole("button", { name: "Pause", exact: true }).first().click();
  const heard = await page
    .locator("audio")
    .evaluate((a: HTMLAudioElement) => Math.floor(a.currentTime));

  // The page goes away while the server still fails, so nothing it sends
  // can be what stores the listen.
  await page.close();
  expect(await newRows(request, before)).toEqual([]);

  await setFailing(request, false);
  const reopened = await context.newPage();
  const taken = reopened.waitForResponse(
    (response) => response.url().endsWith("/api/collect") && response.status() === 200,
  );
  await gotoAndHydrate(reopened, "/sets");
  await taken;

  await expect.poll(() => newRows(request, before), { timeout: 15_000 }).toHaveLength(1);
  const [stored] = await newRows(request, before);
  expect(stored?.set_id).toBe(setId);
  // A second or so of slack: the report counts audio that played, in whole seconds.
  expect(stored?.listened_seconds).toBeGreaterThanOrEqual(heard - 2);
});
