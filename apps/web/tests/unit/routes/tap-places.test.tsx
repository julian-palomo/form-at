import type { MusicSet } from "@form-at/data/sets";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FullPlayer } from "~/components/player/FullPlayer";
import { Route } from "~/routes/sets/$setId";
import { useStore } from "~/store";

// A share or save tap is recorded with the place it happened. The buttons on
// the set page and in the full player are the same components as elsewhere,
// so what tells their taps apart is the value each of these two screens
// passes. These tests tap the real screens.

vi.mock("~/hooks/useSaveGate", () => ({
  useSaveGate: () => ({ allow: true }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    // The full player closes itself when the path changes; it never does here.
    useRouterState: () => "/sets",
    Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  };
});
// PageLayout reads the router's location for its transition; no router here.
vi.mock("~/components/PageLayout", () => ({
  PageLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const set: MusicSet = {
  id: "test-set",
  title: "Test Night",
  artist: "test_artist",
  date: "2026-01-01",
  src: "https://example.invalid/test.mp3",
};

async function tapAndReadBeacon(name: RegExp): Promise<unknown> {
  const beaconSpy = navigator.sendBeacon as ReturnType<typeof vi.fn>;
  await userEvent.setup().click(screen.getByRole("button", { name }));
  const [, blob] = beaconSpy.mock.calls[0] as [string, Blob];
  const body: unknown = JSON.parse(await blob.text());
  return body;
}

beforeEach(() => {
  vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
  useStore.setState({ nowPlaying: null, isPlaying: false, offlineSets: {} });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the set page", () => {
  function renderSetPage() {
    vi.spyOn(Route, "useLoaderData").mockReturnValue({ set, stats: null });
    vi.spyOn(Route, "useSearch").mockReturnValue({});
    vi.spyOn(Route, "useNavigate").mockReturnValue(vi.fn());
    const Page = Route.options.component as ComponentType;
    render(<Page />);
  }

  it("sends its share tap as made on the set page", async () => {
    renderSetPage();
    expect(await tapAndReadBeacon(/share_set/i)).toMatchObject({
      event_type: "share_click",
      place: "set-page",
    });
  });

  it("sends its save tap as made on the set page", async () => {
    renderSetPage();
    expect(await tapAndReadBeacon(/save_for_offline/i)).toMatchObject({
      event_type: "save_click",
      place: "set-page",
    });
  });
});

describe("the full player", () => {
  it("sends its share tap as made in the player", async () => {
    useStore.setState({ nowPlaying: set, fullPlayerOpen: true });
    render(
      <FullPlayer
        audioRef={{ current: null }}
        isPlaying={false}
        loading={false}
        hasError={false}
        togglePlay={vi.fn()}
        seek={vi.fn()}
        hasPrev={false}
        hasNext={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
        containerRef={{ current: null }}
        isDragging={false}
        setIsDragging={vi.fn()}
      />,
    );
    expect(await tapAndReadBeacon(/share_set/i)).toMatchObject({
      event_type: "share_click",
      place: "player",
    });
  });
});
