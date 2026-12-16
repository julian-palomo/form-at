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

describe("MusicPage", () => {
  it("asks the four questions, says the period and marks sample data", () => {
    show(sample());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Music");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "How much is listened?",
      "Which set is liked most?",
      "Where is it listened from?",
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
    });
    expect(sentences()).toEqual([
      "The listening numbers couldn't be read just now.",
      "The sets couldn't be read just now.",
      "The countries couldn't be read just now.",
    ]);
    expect(screen.getByText("The leaving curves couldn't be read just now.")).toBeTruthy();
    expect(screen.queryByRole("group", { name: /Hours listened/ })).toBeNull();
    expect(screen.getByTestId("sets-list")).toBeTruthy();
    expect(screen.getByTestId("upload-form")).toBeTruthy();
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
