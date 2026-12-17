import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MusicPage } from "~/components/music/MusicPage";
import type { Music } from "~/data/music";
import { sampleMusic } from "~/data/sample-music";
import { MUSIC_HOW_TO_READ } from "~/utils/musicSentences";

// The list and the form have their own tests; here they only need to be there.
vi.mock("~/components/SetsList", () => ({
  SetsList: () => <div data-testid="sets-list" />,
}));
vi.mock("~/components/UploadSetForm", () => ({
  UploadSetForm: () => <div data-testid="upload-form" />,
}));

const NOW = new Date("2026-12-16T12:00:00Z");
const sample = () => sampleMusic(NOW);
const show = (music: Music | null) =>
  render(<MusicPage music={music} sets={[]} recentDeletions={[]} onChanged={() => {}} />);
const bars = (name: string) => within(screen.getByRole("group", { name })).getAllByRole("button");
const sentences = () => screen.getAllByTestId("answer").map((p) => p.textContent);
const tapPlacesBlock = () => {
  const block = screen
    .getByRole("heading", { level: 2, name: "Where do people share and save from?" })
    .closest("section");
  if (!block) throw new Error("no block for the tap places");
  return block;
};
const rowsOf = (list: string) =>
  within(screen.getByRole("list", { name: list }))
    .getAllByRole("listitem")
    .map((row) => row.textContent);

describe("MusicPage", () => {
  it("asks the six questions, says the period and marks sample data", () => {
    show(sample());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Music");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "How much is listened?",
      "Which set is liked most?",
      "Where is it listened from?",
      "Where do people share and save from?",
      "When do people listen?",
      "At which minute do people leave a set?",
    ]);
    expect(screen.getByText(/19 Oct to 13 Dec/)).toBeTruthy();
    expect(screen.getByText("sample data")).toBeTruthy();
  });

  it("draws eight weeks, and 56 days after the switch, with the same sentences", async () => {
    const user = userEvent.setup();
    show(sample());
    const before = sentences();
    expect(bars("Hours listened each week")).toHaveLength(8);
    await user.click(screen.getByRole("button", { name: "days" }));
    expect(bars("Hours listened each day")).toHaveLength(56);
    expect(sentences()).toEqual(before);
  });

  it("gives every set a row, and says so for one nobody listened to", () => {
    show(sample());
    const rows = within(screen.getByRole("list", { name: "sets" })).getAllByRole("listitem");
    expect(rows).toHaveLength(6);
    expect(rows[0]?.textContent).toContain("hubey · Form:at 002");
    expect(rows[0]?.textContent).toContain("9.4 h");
    expect(rows[0]?.textContent).toContain("38%");
    expect(rows[5]?.textContent).toContain("not listened to");
  });

  it("draws a leaving curve only for a set with enough listens, and counts the others", () => {
    show(sample());
    const curve = bars("Leaving curve of hubey · Form:at 002");
    expect(curve).toHaveLength(11);
    expect(curve[3]?.getAttribute("aria-label")).toBe(
      "30% into the set: 58% of listens still going",
    );
    expect(screen.queryByRole("group", { name: /Leaving curve of t\.i\.l\./ })).toBeNull();
    expect(screen.getByText(/t\.i\.l\. · Form:at 002: 7 of 20 listens/)).toBeTruthy();
  });

  it("always says listens are counted better since 16 Dec, on the hours and on the curve", () => {
    show(sample());
    const notes = screen.getAllByText((_, node) =>
      Boolean(node?.tagName === "P" && node.textContent?.includes(MUSIC_HOW_TO_READ.countedBetter)),
    );
    expect(notes).toHaveLength(2);
  });

  it("shows each block that couldn't be read as unavailable, and keeps the list and the form", () => {
    show({
      ...sample(),
      listening: null,
      savedShare: null,
      setRows: null,
      countries: null,
      curves: null,
      listeningTimes: null,
      tapPlaces: null,
    });
    expect(sentences()).toEqual([
      "The listening numbers couldn't be read just now.",
      "The sets couldn't be read just now.",
      "The countries couldn't be read just now.",
      "The places of shares and saves couldn't be read just now.",
      "When people listen couldn't be read just now.",
    ]);
    expect(screen.queryByRole("group", { name: /Listens by/ })).toBeNull();
    expect(screen.getByText("The leaving curves couldn't be read just now.")).toBeTruthy();
    expect(screen.queryByRole("group", { name: /Hours listened/ })).toBeNull();
    expect(screen.getByTestId("sets-list")).toBeTruthy();
    expect(screen.getByTestId("upload-form")).toBeTruthy();
  });

  it("draws listens by day of the week and by hour, and says a bar's number on focus", async () => {
    show(sample());
    const days = bars("Listens by day of the week");
    const hours = bars("Listens by hour of the day");
    expect(days).toHaveLength(7);
    expect(hours).toHaveLength(24);
    expect(days[6]?.getAttribute("aria-label")).toBe("Sunday: 22 listens");
    expect(hours[21]?.getAttribute("aria-label")).toBe("21:00 to 21:59: 9 listens");
    expect(sentences()).toContain("Listens start most often on Sunday, and around 9pm.");
    const sunday = days[6];
    if (!sunday) throw new Error("no bar for Sunday");
    await userEvent.hover(sunday);
    expect(
      within(screen.getByRole("group", { name: "Listens by day of the week" })).getByRole("status")
        .textContent,
    ).toBe("Sunday: 22 listens");
  });

  it("keeps the other blocks when only the listening times couldn't be read", () => {
    show({ ...sample(), listeningTimes: null });
    expect(sentences()).toContain("When people listen couldn't be read just now.");
    expect(screen.queryByRole("group", { name: /Listens by/ })).toBeNull();
    expect(bars("Hours listened each week")).toHaveLength(8);
    expect(screen.getByRole("list", { name: "sets" })).toBeTruthy();
    expect(bars("Leaving curve of hubey · Form:at 002")).toHaveLength(11);
  });

  it("still draws the few listens there are under the too-few sentence", () => {
    const byWeekday = [0, 0, 0, 0, 1, 2, 2];
    const byHour = Array<number>(24).fill(0);
    byHour[21] = 5;
    show({ ...sample(), listeningTimes: { byWeekday, byHour, listens: 5 } });
    expect(sentences()).toContain(
      "Too few listens in these eight weeks to say when people listen: 5 so far.",
    );
    expect(bars("Listens by day of the week")).toHaveLength(7);
    expect(bars("Listens by hour of the day")).toHaveLength(24);
  });

  it("draws no chart when no listen started", () => {
    show({
      ...sample(),
      listeningTimes: {
        byWeekday: Array<number>(7).fill(0),
        byHour: Array<number>(24).fill(0),
        listens: 0,
      },
    });
    expect(sentences()).toContain("No listens started in these eight weeks.");
    expect(screen.queryByRole("group", { name: /Listens by/ })).toBeNull();
  });

  it("lists the three tap places for shares and for saves, largest first, a place with no taps at 0", () => {
    show({
      ...sample(),
      tapPlaces: {
        shares: { card: 3, "set-page": 0, player: 9 },
        saves: { card: 2, "set-page": 2, player: 0 },
      },
    });
    const block = tapPlacesBlock();
    expect(rowsOf("Shares by place")).toEqual(["Player9", "Set card3", "Set page0"]);
    expect(rowsOf("Saves by place")).toEqual(["Set card2", "Set page2", "Player0"]);
    expect(within(block).getByText("Shares · 12 taps · last 4 weeks and this week")).toBeTruthy();
    expect(within(block).getByText("Saves · 4 taps · last 4 weeks and this week")).toBeTruthy();
    expect(block.textContent).toContain(MUSIC_HOW_TO_READ.tapPlaces);
    expect(MUSIC_HOW_TO_READ.tapPlaces).toContain("taps from before have none and are left out");
    expect(MUSIC_HOW_TO_READ.tapPlaces).toContain("These are taps, not people");
    expect(MUSIC_HOW_TO_READ.tapPlaces).toContain("also counts this week so far");
    expect(MUSIC_HOW_TO_READ.tapPlaces).toContain("only from 10 taps of that kind");
    expect(within(block).getByText(/Too few saves to say from where: 4 so far\./)).toBeTruthy();
  });

  it("shows figures for the tap places with the sample data", () => {
    show(sample());
    for (const list of ["Shares by place", "Saves by place"]) {
      const first = rowsOf(list)[0] ?? "";
      expect(Number(first.replace(/\D/g, ""))).toBeGreaterThan(0);
    }
  });

  it("says since when a tap's place is stored while no tap has one, and draws no bars", () => {
    const none = { card: 0, "set-page": 0, player: 0 };
    show({ ...sample(), tapPlaces: { shares: none, saves: none } });
    const block = tapPlacesBlock();
    expect(
      within(block).getByText(
        "The place of a tap is stored since 16 Dec. The bars appear here with the first share or save.",
      ),
    ).toBeTruthy();
    expect(within(block).queryByRole("list")).toBeNull();
  });

  it("says the tap places couldn't be read, with no bars and no 0", () => {
    show({ ...sample(), tapPlaces: null });
    const block = tapPlacesBlock();
    expect(within(block).getByTestId("answer").textContent).toBe(
      "The places of shares and saves couldn't be read just now.",
    );
    expect(within(block).queryByRole("list")).toBeNull();
    const besidesTheNote = (block.textContent ?? "").replace(MUSIC_HOW_TO_READ.tapPlaces, "");
    expect(besidesTheNote).not.toContain("0");
  });

  it("keeps the list and the form when the questions have no data at all", () => {
    show(null);
    expect(screen.getByText(/couldn't be read/)).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
    expect(screen.getByTestId("sets-list")).toBeTruthy();
    expect(screen.getByTestId("upload-form")).toBeTruthy();
  });

  it("links to the upload form from the top", () => {
    show(sample());
    expect(screen.getByRole("link", { name: "upload a set" }).getAttribute("href")).toBe("#upload");
    expect(document.getElementById("upload")).not.toBeNull();
  });
});
