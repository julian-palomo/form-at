import type { MusicSet } from "@form-at/data/sets";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SetsBrowser } from "~/components/sets/SetsBrowser";
import type { SaveGate } from "~/hooks/useSaveGate";
import { useStore } from "~/store";

// The sets page below its three figures: the search field, the filters and
// the list. The DJs and nights are real ones from the catalogue's data, since
// the filters read their photos, flyers and short names from it.

const { gate } = vi.hoisted(() => ({ gate: { current: { allow: true } as SaveGate } }));
vi.mock("~/hooks/useSaveGate", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/hooks/useSaveGate")>();
  return { ...actual, useSaveGate: () => gate.current };
});
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return { ...actual, useNavigate: () => vi.fn() };
});

function set(id: string, artist: string, djId: string, eventId: string, title: string): MusicSet {
  return {
    id,
    artist,
    djId,
    eventId,
    title,
    date: "2026-01-01",
    duration: "1:30:00",
    src: `https://example.invalid/${id}.mp3`,
  };
}

const sets = [
  set("unreal-003", "Unreal", "unreal", "format-003", "Form:at 003"),
  set("til-003", "t.i.l.", "til", "format-003", "Form:at 003"),
  set("hubey-ss", "hubey", "hubey", "seafield-sound", "Seafield Sound"),
  set("brandon-002", "Brandon Lee Vear", "brandon-lee-vear", "format-002", "Form:at 002"),
  set("hubey-002", "hubey", "hubey", "format-002", "Form:at 002"),
  set("hubey-001", "hubey", "hubey", "format-001", "Form:at 001"),
];

const inApp: SaveGate = { allow: true };
const inTab: SaveGate = { allow: false, reason: "cannot-install", hint: "use-chrome" };

function headings(): string[] {
  return screen.queryAllByRole("heading").map((h) => h.textContent ?? "");
}

// Each card's surface is a `div[role=button]` named after its DJ and night.
function cardCount(): number {
  return screen.getAllByRole("listitem").length;
}

beforeEach(() => {
  gate.current = inTab;
  useStore.setState({ nowPlaying: null, isPlaying: false, offlineSets: {} });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SetsBrowser with nothing active", () => {
  it("lists only the two newest nights, each under its heading, and offers the older ones", () => {
    render(<SetsBrowser sets={sets} />);
    expect(headings()).toEqual([
      expect.stringMatching(/Form:at 003.*28\.08\.26/),
      expect.stringMatching(/Seafield Sound.*24\.07\.26/),
    ]);
    expect(cardCount()).toBe(3);
    expect(screen.getByRole("button", { name: /older nights · 3 sets/ })).toBeInTheDocument();
  });

  it("shows a card's length under a heading, not the night again", () => {
    render(<SetsBrowser sets={sets} />);
    const first = screen.getAllByRole("listitem")[0];
    if (!first) throw new Error("no card");
    expect(within(first).getByText("1h 30m")).toBeInTheDocument();
    expect(within(first).queryByText(/Form:at 003/)).not.toBeInTheDocument();
  });

  it("lists every night after a tap on the older nights control, which then goes", async () => {
    render(<SetsBrowser sets={sets} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /older nights/ }));
    expect(headings()).toHaveLength(4);
    expect(cardCount()).toBe(6);
    expect(screen.queryByRole("button", { name: /older nights/ })).not.toBeInTheDocument();
  });

  it("shows no count and no clear", () => {
    render(<SetsBrowser sets={sets} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.queryByRole("button", { name: /^\[ clear \]$/ })).not.toBeInTheDocument();
  });
});

describe("SetsBrowser search", () => {
  it("narrows the list as the visitor types, with no submit, and says how many sets match", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.type(screen.getByRole("searchbox", { name: /search sets/i }), "hub");
    expect(cardCount()).toBe(3);
    expect(screen.getByRole("status")).toHaveTextContent("3 sets");
    expect(screen.getByRole("button", { name: /^\[ clear \]$/ })).toBeInTheDocument();
  });

  it("searches the older nights too, and draws the cards with their night and no heading", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.type(screen.getByRole("searchbox", { name: /search sets/i }), "brandon");
    expect(headings()).toEqual([]);
    expect(cardCount()).toBe(1);
    expect(screen.getAllByText(/Form:at 002/).length).toBeGreaterThan(0);
    expect(screen.getByRole("status")).toHaveTextContent("1 set");
  });

  it("empties the field with the mark inside it", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    const field = screen.getByRole("searchbox", { name: /search sets/i });
    expect(screen.queryByRole("button", { name: /clear search/i })).not.toBeInTheDocument();
    await user.type(field, "hub");
    await user.click(screen.getByRole("button", { name: /clear search/i }));
    expect(field).toHaveValue("");
    expect(headings()).toHaveLength(2);
  });

  it("says so when nothing matches, and clear brings the list back", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.type(screen.getByRole("searchbox", { name: /search sets/i }), "xyz");
    expect(screen.getByText("no sets match")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 sets");
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    const [clear] = screen.getAllByRole("button", { name: /^\[ clear \]$/ });
    if (!clear) throw new Error("no clear");
    await user.click(clear);
    expect(screen.getByRole("searchbox", { name: /search sets/i })).toHaveValue("");
    expect(headings()).toHaveLength(2);
  });
});

describe("SetsBrowser filters", () => {
  it("unfolds the DJs with residents before guests", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    expect(screen.queryByRole("button", { name: "hubey" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "djs" }));
    const row = screen.getByRole("group", { name: /filter by dj/i });
    const names = within(row)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["t.i.l.", "hubey", "Unreal", "Brandon Lee Vear"]);
    expect(within(row).getByText("brandon")).toBeInTheDocument();
  });

  it("folds the row on a choice and turns the control into the choice; a tap on it removes it", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.click(screen.getByRole("button", { name: "djs" }));
    await user.click(screen.getByRole("button", { name: "hubey" }));

    expect(screen.queryByRole("group", { name: /filter by dj/i })).not.toBeInTheDocument();
    const chosen = screen.getByRole("button", { name: /remove filter: hubey/i });
    expect(chosen).toHaveTextContent("[ hubey × ]");
    expect(cardCount()).toBe(3);
    expect(headings()).toEqual([]);

    await user.click(chosen);
    expect(screen.getByRole("button", { name: "djs" })).toBeInTheDocument();
    expect(headings()).toHaveLength(2);
  });

  it("unfolds the nights by their short name, and a chosen night combines with a chosen DJ", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.click(screen.getByRole("button", { name: "events" }));
    const row = screen.getByRole("group", { name: /filter by event/i });
    expect(
      within(row)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["003", "SS26", "002", "001"]);
    await user.click(within(row).getByRole("button", { name: "Form:at 002" }));
    expect(screen.getByRole("button", { name: /remove filter: 002/i })).toHaveTextContent(
      "[ 002 × ]",
    );
    expect(cardCount()).toBe(2);

    await user.click(screen.getByRole("button", { name: "djs" }));
    await user.click(screen.getByRole("button", { name: "hubey" }));
    expect(cardCount()).toBe(1);
    expect(screen.getByRole("status")).toHaveTextContent("1 set");
  });

  it("clear resets the text and every filter together", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.type(screen.getByRole("searchbox", { name: /search sets/i }), "hub");
    await user.click(screen.getByRole("button", { name: "events" }));
    await user.click(screen.getByRole("button", { name: "Form:at 002" }));
    await user.click(screen.getByRole("button", { name: /^\[ clear \]$/ }));

    expect(screen.getByRole("searchbox", { name: /search sets/i })).toHaveValue("");
    expect(screen.getByRole("button", { name: "events" })).toBeInTheDocument();
    expect(headings()).toHaveLength(2);
  });

  it("opens one row at a time", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.click(screen.getByRole("button", { name: "djs" }));
    await user.click(screen.getByRole("button", { name: "events" }));
    expect(screen.queryByRole("group", { name: /filter by dj/i })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: /filter by event/i })).toBeInTheDocument();
  });
});

describe("SetsBrowser saved filter", () => {
  it("is not offered in a browser tab", () => {
    gate.current = inTab;
    render(<SetsBrowser sets={sets} />);
    expect(screen.queryByRole("button", { name: /saved/ })).not.toBeInTheDocument();
  });

  it("is offered in the installed app and keeps only the sets saved on the device", async () => {
    gate.current = inApp;
    useStore.setState({
      offlineSets: {
        "hubey-001": { status: "saved", bytesTotal: 1, savedAt: 1 },
        "til-003": { status: "downloading", bytesDownloaded: 0, bytesTotal: 1, startedAt: 1 },
      },
    });
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.click(screen.getByRole("button", { name: "saved" }));

    expect(cardCount()).toBe(1);
    expect(screen.getByRole("status")).toHaveTextContent("1 set");
    const on = screen.getByRole("button", { name: /remove filter: saved/i });
    expect(on).toHaveTextContent("[ saved × ]");

    await user.click(on);
    expect(screen.getByRole("button", { name: "saved" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("SetsBrowser's motion", () => {
  const entry = "motion-safe:animate-card-in";
  // A card's surface: the Card inside each list item.
  const surfaces = () => screen.getAllByRole("listitem").map((li) => li.firstElementChild);

  it("draws the cards it arrives with with their entry", () => {
    render(<SetsBrowser sets={sets} />);
    expect(surfaces().every((card) => card?.classList.contains(entry))).toBe(true);
  });

  it("draws the cards a search brings in without the entry", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.type(screen.getByRole("searchbox", { name: /search sets/i }), "brandon");
    const [card] = surfaces();
    expect(card).not.toHaveClass(entry);
  });

  it("presses the djs, events and saved toggles", async () => {
    gate.current = inApp;
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    for (const name of ["djs", "events", "saved"]) {
      const toggle = screen.getByRole("button", { name });
      await user.pointer({ keys: "[MouseLeft>]", target: toggle });
      expect(toggle).toHaveAttribute("data-pressed");
      await user.pointer({ keys: "[/MouseLeft]", target: toggle });
      expect(toggle).not.toHaveAttribute("data-pressed");
    }
  });

  it("ends a DJ photo's press when the finger drags the row sideways", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.click(screen.getByRole("button", { name: "djs" }));
    const chip = screen.getByRole("button", { name: "hubey" });
    await user.pointer({
      keys: "[MouseLeft>]",
      target: chip,
      coords: { clientX: 20, clientY: 10 },
    });
    expect(chip).toHaveAttribute("data-pressed");
    await user.pointer({ target: chip, coords: { clientX: 50, clientY: 10 } });
    expect(chip).not.toHaveAttribute("data-pressed");
  });

  it("presses a night's flyer", async () => {
    const user = userEvent.setup();
    render(<SetsBrowser sets={sets} />);
    await user.click(screen.getByRole("button", { name: "events" }));
    const row = screen.getByRole("group", { name: /filter by event/i });
    const [flyer] = within(row).getAllByRole("button");
    if (!flyer) throw new Error("no flyer");
    await user.pointer({ keys: "[MouseLeft>]", target: flyer });
    expect(flyer).toHaveAttribute("data-pressed");
    await user.pointer({ keys: "[/MouseLeft]", target: flyer });
    expect(flyer).not.toHaveAttribute("data-pressed");
  });
});
