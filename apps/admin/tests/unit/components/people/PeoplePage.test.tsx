import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { PeoplePage } from "~/components/people/PeoplePage";
import type { People } from "~/data/people";
import { samplePeople } from "~/data/sample-people";

const NOW = new Date("2026-12-16T12:00:00Z");
const sample = () => samplePeople(NOW);
const show = (people: People | null) =>
  render(
    <PeoplePage people={people}>
      <div data-testid="earlier" />
    </PeoplePage>,
  );
const rowsOf = (name: string) =>
  within(screen.getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((row) => row.textContent);
const bars = (name: string) => within(screen.getByRole("group", { name })).getAllByRole("button");
const sentences = () => screen.getAllByTestId("answer").map((p) => p.textContent);

describe("PeoplePage", () => {
  it("asks the three questions, says the period and marks sample data", () => {
    show(sample());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("People");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Is the app being installed?",
      "Do people who install turn on push?",
      "Do they come back?",
      "Earlier charts",
    ]);
    expect(screen.getByText(/19 Oct to 13 Dec/)).toBeTruthy();
    expect(screen.getByText("sample data")).toBeTruthy();
  });

  it("lists the install rows in their order, each with its number", () => {
    show(sample());
    expect(rowsOf("Installing the app, last 4 weeks")).toEqual([
      "Visits to the site350",
      "Installing was offered96",
      "Closed with not now21",
      "Installed6",
    ]);
    expect(rowsOf("Our question about push, last 4 weeks")).toEqual([
      "Times we asked9",
      "Said yes5",
      "Said not now3",
    ]);
  });

  it("says how many days the visits cover when some were not read", () => {
    show({ ...sample(), visits: { visits: 300, daysRead: 26 } });
    expect(rowsOf("Installing the app, last 4 weeks")[0]).toBe(
      "Visits to the site, 26 of 28 days read300",
    );
  });

  it("keeps the other install rows when the visits were not read", () => {
    for (const visits of [null, { visits: null, daysRead: 0 }]) {
      const view = show({ ...sample(), visits });
      expect(rowsOf("Installing the app, last 4 weeks")).toEqual([
        "Visits to the sitenot read",
        "Installing was offered96",
        "Closed with not now21",
        "Installed6",
      ]);
      view.unmount();
    }
  });

  it("says the installs couldn't be read, and still renders the other two blocks", () => {
    show({ ...sample(), installSteps: null });
    expect(sentences()[0]).toBe("The installs couldn't be read just now.");
    expect(screen.queryByRole("list", { name: "Installing the app, last 4 weeks" })).toBeNull();
    expect(rowsOf("Our question about push, last 4 weeks")).toHaveLength(3);
    expect(bars("App opens each week")).toHaveLength(8);
  });

  it("draws no chart for opens that couldn't be read", () => {
    show({ ...sample(), appOpens: null, pushAsks: null });
    expect(sentences()[2]).toBe("The app opens couldn't be read just now.");
    expect(screen.queryByRole("group", { name: /App opens each/ })).toBeNull();
    expect(
      screen.queryByRole("list", { name: "Our question about push, last 4 weeks" }),
    ).toBeNull();
  });

  it("draws eight weeks, and 56 days after the switch, with the same sentences", async () => {
    const user = userEvent.setup();
    show(sample());
    const before = sentences();
    expect(bars("App opens each week")).toHaveLength(8);
    await user.click(screen.getByRole("button", { name: "days" }));
    expect(bars("App opens each day")).toHaveLength(56);
    expect(sentences()).toEqual(before);
  });

  it("keeps the earlier charts folded until asked, and folds them again", async () => {
    const user = userEvent.setup();
    show(sample());
    expect(screen.queryByTestId("earlier")).toBeNull();
    const open = screen.getByRole("button", { name: "Show the earlier charts" });
    expect(open.getAttribute("aria-expanded")).toBe("false");
    await user.click(open);
    expect(screen.getByTestId("earlier")).toBeTruthy();
    const close = screen.getByRole("button", { name: "Hide the earlier charts" });
    expect(close.getAttribute("aria-expanded")).toBe("true");
    await user.click(close);
    expect(screen.queryByTestId("earlier")).toBeNull();
  });

  it("says the numbers couldn't be read at all, and still offers the earlier charts", async () => {
    const user = userEvent.setup();
    show(null);
    expect(
      screen.getByText("The People numbers couldn't be read from this environment."),
    ).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2, name: /\?$/ })).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Show the earlier charts" }));
    expect(screen.getByTestId("earlier")).toBeTruthy();
  });
});
