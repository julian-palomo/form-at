import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UiSounds, requestUiSound } from "~/components/UiSounds";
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

// One of each kind of control, marked the way the app marks them.
function Page() {
  return (
    <>
      <UiSounds />
      <a href="/sets" data-sound="tick">
        sets
      </a>
      <a href="/" data-sound="tick" aria-label="Form:at home">
        logo
      </a>
      <button type="button">
        <span data-bracket="open">[</span> share_set <span data-bracket="close">]</span>
      </button>
      <button type="button" aria-label="Share set">
        icon
      </button>
      {/* biome-ignore lint/a11y/useSemanticElements: Card draws its surface this way when it holds an action (a button can't nest one). */}
      <div role="button" tabIndex={0} aria-label="set card">
        card
        <span data-ui-sound="off">
          <button type="button" aria-label="Play set">
            ▶
          </button>
        </span>
      </div>
      <a href="/events/format-004">event</a>
      <a href="https://instagram.com/formatglasgow">instagram</a>
      <a href="/share" target="_blank" rel="noreferrer">
        whatsapp
      </a>
      <a href="/format-004.ics" download>
        ics
      </a>
      <button type="button" disabled>
        disabled
      </button>
      <input aria-label="search" />
      <dialog open aria-label="options">
        <button type="button">close</button>
      </dialog>
      <dialog open aria-label="story">
        {/* The Modal's own close button sits outside the flow's root. */}
        <button type="button">
          <span data-bracket="open">[</span> story_close <span data-bracket="close">]</span>
        </button>
        <div data-ui-sound="off">
          <button type="button">preview</button>
        </div>
      </dialog>
    </>
  );
}

// The decision waits for the control's own handler (a setTimeout 0); two
// sounds in a row need the 120ms gap between them.
const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
const gap = () => act(() => new Promise((r) => setTimeout(r, 130)));

async function pressEach(names: (string | RegExp)[], role: "button" | "link" = "button") {
  const user = userEvent.setup();
  for (const name of names) {
    await user.click(screen.getByRole(role, { name }));
    await settle();
    await gap();
  }
}

beforeEach(() => {
  played.length = 0;
  prepared.n = 0;
  useStore.setState({ isPlaying: false, offlineSets: {} });
  // On by default (uiSoundsFlag): no device here has opted out.
  localStorage.removeItem("form-at-sounds");
});
afterEach(() => vi.restoreAllMocks());

describe("UiSounds: tick, for changing section", () => {
  it("ticks for a nav tab and for the logo", async () => {
    render(<Page />);
    await pressEach(["sets", "Form:at home"], "link");
    expect(played).toEqual(["tick", "tick"]);
  });

  it("ticks for a completed swipe, which asks for it itself", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Share set" }));
    await settle();
    await gap();
    played.length = 0;
    act(() => requestUiSound("tick"));
    await settle();
    expect(played).toEqual(["tick"]);
  });
});

describe("UiSounds: key, for every other control the site answers", () => {
  it("keys for a bracket button, an icon button and a card", async () => {
    render(<Page />);
    await pressEach([/share_set/, "Share set", "set card"]);
    expect(played).toEqual(["key", "key", "key"]);
  });

  it("keys for a link within the site", async () => {
    render(<Page />);
    await pressEach(["event"], "link");
    expect(played).toEqual(["key"]);
  });

  it("keys for a dialog's close button, a click outside it and Escape", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await pressEach(["close"]);
    await user.click(screen.getByRole("dialog", { name: "options" }));
    await settle();
    await gap();
    await user.keyboard("{Escape}");
    await settle();
    expect(played).toEqual(["key", "key", "key"]);
  });
});

describe("UiSounds: silent", () => {
  it("for a control that plays music, inside its card too", async () => {
    render(<Page />);
    await pressEach(["Play set"]);
    expect(played).toEqual([]);
  });

  it("for links that leave the site or download", async () => {
    render(<Page />);
    await pressEach(["instagram", "whatsapp", "ics"], "link");
    expect(played).toEqual([]);
  });

  it("for a disabled control and for typing", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "disabled" }));
    await user.type(screen.getByRole("textbox", { name: "search" }), "hub");
    await settle();
    expect(played).toEqual([]);
  });

  it("anywhere in a Story dialog, its close button and Escape included", async () => {
    const user = userEvent.setup();
    const { container } = render(<Page />);
    // Only the Story dialog open, so Escape belongs to it.
    container.querySelector('dialog[aria-label="options"]')?.removeAttribute("open");
    await pressEach(["preview", /story_close/]);
    await user.keyboard("{Escape}");
    await settle();
    expect(played).toEqual([]);
  });

  it("while a set plays", async () => {
    useStore.setState({ isPlaying: true });
    render(<Page />);
    await pressEach([/share_set/]);
    await pressEach(["sets"], "link");
    expect(played).toEqual([]);
  });

  it("for a click no tap or key came before", async () => {
    render(<Page />);
    act(() => screen.getByRole("button", { name: /share_set/ }).click());
    await settle();
    expect(played).toEqual([]);
  });
});

describe("UiSounds behind its flag", () => {
  it("plays nothing, and makes no audio context, on a device that opted out", async () => {
    localStorage.setItem("form-at-sounds", "off");
    render(<Page />);
    await pressEach([/share_set/]);
    await pressEach(["sets"], "link");
    act(() => requestUiSound("tick"));
    await settle();
    expect(played).toEqual([]);
    expect(prepared.n).toBe(0);
  });
});

describe("UiSounds: the saved chime", () => {
  const downloading = {
    status: "downloading" as const,
    bytesDownloaded: 1,
    bytesTotal: 2,
    startedAt: 1,
  };
  const saved = { status: "saved" as const, bytesTotal: 2, savedAt: 2 };

  async function tappedOnce() {
    render(<Page />);
    await pressEach([/share_set/]);
    played.length = 0;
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
