import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UiSounds } from "~/components/UiSounds";
import { useStore } from "~/store";

// The sound module is replaced by a recorder: these tests are about which
// press asks for which sound, not about Web Audio.
const { played, prepared } = vi.hoisted(() => ({ played: [] as string[], prepared: { n: 0 } }));
vi.mock("~/utils/uiSounds", () => ({
  prepareSounds: () => {
    prepared.n += 1;
  },
  hasSoundContext: () => prepared.n > 0,
  playSound: (sound: string) => {
    played.push(sound);
  },
}));

// Each control as the app marks it: a nav tab, a bracket button, a plain
// button, and a bracket button in a Story dialog.
function Page() {
  return (
    <>
      <UiSounds />
      <a href="#sets" data-sound="tick">
        sets
      </a>
      <button type="button">
        <span data-bracket="open">[</span> share_set <span data-bracket="close">]</span>
      </button>
      <button type="button">plain</button>
      <dialog open>
        {/* The Modal's own close button sits outside the flow's root. */}
        <button type="button">
          <span data-bracket="open">[</span> close <span data-bracket="close">]</span>
        </button>
        <div data-ui-sound="off">
          <button type="button">
            <span data-bracket="open">[</span> preview <span data-bracket="close">]</span>
          </button>
        </div>
      </dialog>
    </>
  );
}

// The decision waits for the control's own handler (a setTimeout 0).
const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
  played.length = 0;
  prepared.n = 0;
  useStore.setState({ isPlaying: false, offlineSets: {} });
});
afterEach(() => vi.restoreAllMocks());

describe("UiSounds", () => {
  it("ticks for a nav tab and keys for a bracket control", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("link", { name: "sets" }));
    await settle();
    await new Promise((r) => setTimeout(r, 130));
    await user.click(screen.getByRole("button", { name: /share_set/ }));
    await settle();
    expect(played).toEqual(["tick", "key"]);
  });

  it("stays silent for a plain button and inside a Story dialog", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "plain" }));
    await user.click(screen.getByRole("button", { name: /preview/ }));
    await settle();
    await new Promise((r) => setTimeout(r, 130));
    await user.click(screen.getByRole("button", { name: /close/ }));
    await settle();
    expect(played).toEqual([]);
  });

  it("stays silent while a set plays", async () => {
    const user = userEvent.setup();
    useStore.setState({ isPlaying: true });
    render(<Page />);
    await user.click(screen.getByRole("button", { name: /share_set/ }));
    await settle();
    expect(played).toEqual([]);
  });

  it("stays silent for a click no tap or key came before", async () => {
    render(<Page />);
    act(() => screen.getByRole("button", { name: /share_set/ }).click());
    await settle();
    expect(played).toEqual([]);
  });

  describe("the saved chime", () => {
    const downloading = {
      status: "downloading" as const,
      bytesDownloaded: 1,
      bytesTotal: 2,
      startedAt: 1,
    };
    const saved = { status: "saved" as const, bytesTotal: 2, savedAt: 2 };

    async function tappedOnce() {
      const user = userEvent.setup();
      render(<Page />);
      await user.click(screen.getByRole("button", { name: /share_set/ }));
      await settle();
      played.length = 0;
      await new Promise((r) => setTimeout(r, 130));
    }

    it("chimes when a save finishes in view", async () => {
      await tappedOnce();
      act(() => useStore.setState({ offlineSets: { a: downloading } }));
      act(() => useStore.setState({ offlineSets: { a: saved } }));
      expect(played).toEqual(["chime"]);
    });

    it("doesn't chime for a set that comes back saved from storage", async () => {
      await tappedOnce();
      act(() => useStore.setState({ offlineSets: { a: saved } }));
      expect(played).toEqual([]);
    });

    it("doesn't chime when the page is hidden", async () => {
      await tappedOnce();
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      act(() => useStore.setState({ offlineSets: { a: downloading } }));
      act(() => useStore.setState({ offlineSets: { a: saved } }));
      expect(played).toEqual([]);
    });
  });
});
