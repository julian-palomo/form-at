import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setDevMode } from "~/utils/devMode";

// The visit source is read when the tracker's module first loads, so each
// case sets up the page load it wants (address, referrer, kind of load) and
// then imports the module afresh.

function stubPageLoad(opts: { url: string; referrer?: string; navigationType?: string }) {
  window.history.replaceState(null, "", opts.url);
  Object.defineProperty(document, "referrer", {
    configurable: true,
    get: () => opts.referrer ?? "",
  });
  vi.spyOn(performance, "getEntriesByType").mockReturnValue(
    opts.navigationType === undefined
      ? []
      : ([{ type: opts.navigationType }] as unknown as PerformanceEntryList),
  );
}

function stubStandalone() {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === "(display-mode: standalone)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

async function freshTracker() {
  vi.resetModules();
  return (await import("~/components/VisitSourceTracker")).VisitSourceTracker;
}

async function beaconBodies(spy: ReturnType<typeof vi.spyOn>, url: string) {
  return Promise.all(
    spy.mock.calls
      .filter(([to]) => to === url)
      .map(async ([, blob]) => JSON.parse(await (blob as Blob).text())),
  );
}

let beaconSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
});

afterEach(() => {
  setDevMode(false);
  window.history.replaceState(null, "", "/");
  Reflect.deleteProperty(document, "referrer");
  vi.restoreAllMocks();
});

describe("VisitSourceTracker", () => {
  it("sends one visit source for a page load that came with a tag", async () => {
    stubPageLoad({ url: "/sets?ref=instagram", navigationType: "navigate" });
    const VisitSourceTracker = await freshTracker();

    render(<VisitSourceTracker />);

    expect(await beaconBodies(beaconSpy, "/api/visit-source")).toEqual([
      { ref: "instagram", referrerHost: null, landing: "sets" },
    ]);
  });

  it("sends the outside referrer's host, never its path", async () => {
    stubPageLoad({
      url: "/",
      referrer: "https://l.instagram.com/?u=https%3A%2F%2Fformatglasgow.com&e=secret",
      navigationType: "navigate",
    });
    const VisitSourceTracker = await freshTracker();

    render(<VisitSourceTracker />);

    expect(await beaconBodies(beaconSpy, "/api/visit-source")).toEqual([
      { ref: null, referrerHost: "l.instagram.com", landing: "home" },
    ]);
  });

  it("sends a direct arrival from a browser tab", async () => {
    stubPageLoad({ url: "/", navigationType: "navigate" });
    const VisitSourceTracker = await freshTracker();

    render(<VisitSourceTracker />);

    expect(await beaconBodies(beaconSpy, "/api/visit-source")).toEqual([
      { ref: null, referrerHost: null, landing: "home" },
    ]);
  });

  // Opening the installed app is an app launch, counted on its own.
  it("sends nothing for a direct arrival in the installed app", async () => {
    stubStandalone();
    stubPageLoad({ url: "/", navigationType: "navigate" });
    const VisitSourceTracker = await freshTracker();

    render(<VisitSourceTracker />);

    expect(beaconSpy).not.toHaveBeenCalled();
  });

  it("still sends a tagged arrival in the installed app", async () => {
    stubStandalone();
    stubPageLoad({ url: "/sets?ref=push", navigationType: "navigate" });
    const VisitSourceTracker = await freshTracker();

    render(<VisitSourceTracker />);

    expect(await beaconBodies(beaconSpy, "/api/visit-source")).toEqual([
      { ref: "push", referrerHost: null, landing: "sets" },
    ]);
  });

  it.each(["reload", "back_forward"])("sends nothing on a %s", async (navigationType) => {
    stubPageLoad({ url: "/sets?ref=instagram", navigationType });
    const VisitSourceTracker = await freshTracker();

    render(<VisitSourceTracker />);

    expect(beaconSpy).not.toHaveBeenCalled();
  });

  it("sends nothing in dev mode", async () => {
    setDevMode(true);
    stubPageLoad({ url: "/sets?ref=instagram", navigationType: "navigate" });
    const VisitSourceTracker = await freshTracker();

    render(<VisitSourceTracker />);

    expect(beaconSpy).not.toHaveBeenCalled();
  });

  // The address has moved on by the time anything mounts again, and the
  // source is what the page load came with: mounting again sends no second one.
  it("sends once per page load, however often it mounts and wherever the address goes", async () => {
    stubPageLoad({ url: "/sets?ref=instagram", navigationType: "navigate" });
    const VisitSourceTracker = await freshTracker();

    const first = render(<VisitSourceTracker />);
    window.history.pushState(null, "", "/djs?ref=whatsapp");
    first.rerender(<VisitSourceTracker />);
    first.unmount();
    render(<VisitSourceTracker />);

    expect(await beaconBodies(beaconSpy, "/api/visit-source")).toHaveLength(1);
  });

  // A story sticker's link: the set page drops `ref` from the address in an
  // effect, and the router may tidy the address too. Both come after the
  // page's code has loaded, which is when the source is read.
  it("reads the tag as the code loads, so a later change to the address doesn't lose it", async () => {
    stubPageLoad({ url: "/sets/some-set?t=10&ref=story", navigationType: "navigate" });
    const VisitSourceTracker = await freshTracker();
    window.history.replaceState(null, "", "/sets/some-set?t=10");

    render(<VisitSourceTracker />);

    expect(await beaconBodies(beaconSpy, "/api/visit-source")).toEqual([
      { ref: "story", referrerHost: null, landing: "sets/some-set" },
    ]);
  });
});

describe("visitSource on the server", () => {
  it("has no visit source when there is no document", async () => {
    vi.resetModules();
    vi.stubGlobal("document", undefined);
    try {
      const { getFirstVisitSource } = await import("~/utils/visitSource");
      expect(getFirstVisitSource()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
