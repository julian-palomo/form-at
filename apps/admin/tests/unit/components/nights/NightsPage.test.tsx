import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { NightsPage } from "~/components/nights/NightsPage";
import { type SalesPageData, sampleSales } from "~/data/sales";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    search,
    children,
    ...rest
  }: {
    to: string;
    search?: { night?: string };
    children: React.ReactNode;
  }) => (
    <a href={search?.night ? `${to}?night=${search.night}` : to} {...rest}>
      {children}
    </a>
  ),
}));

const past = () => sampleSales("format-003");
const toCome = () => sampleSales(undefined);
const show = (data: SalesPageData) => render(<NightsPage data={data} />);
const headings = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
const rowsOf = (name: string) =>
  within(screen.getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((row) => row.textContent);
const bars = (name: string) => within(screen.getByRole("group", { name })).getAllByRole("button");
const sentences = () => screen.getAllByTestId("answer").map((p) => p.textContent);

describe("NightsPage on a past night", () => {
  it("asks the five questions, then offers the orders", () => {
    show(past());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nights");
    expect(headings()).toEqual([
      "How did the night go?",
      "How much money came in?",
      "When were the tickets bought?",
      "When did people arrive?",
      "Do people repeat between nights?",
      "Orders",
    ]);
    expect(screen.getByText("sample data")).toBeTruthy();
  });

  it("lists who came in and the money at each price", () => {
    show(past());
    expect(rowsOf("People at Form:at 003")).toEqual([
      "Tickets sold online131",
      "Came in with a ticket123",
      "Paid at the door41",
      "Tickets never scanned8",
    ]);
    expect(rowsOf("People and money at each price")).toEqual([
      "Online · early £813 · £104",
      "Online · second £1015 · £150",
      "Online · general £12103 · £1,236",
      "Door · cash26 · £312",
      "Door · card15 · £180",
    ]);
  });

  it("draws a bar per day sold and per half hour, and names the price marks", () => {
    show(past());
    const sold = bars("Tickets paid for each day");
    expect(sold).toHaveLength(26);
    expect(sold[25]?.getAttribute("aria-label")).toBe("Fri 28 Aug: 24 tickets");
    expect(screen.getByText("£10 opens")).toBeTruthy();
    expect(screen.getByText("£12 opens")).toBeTruthy();
    const cameIn = bars("People let in each half hour");
    expect(cameIn).toHaveLength(8);
    expect(cameIn[2]?.getAttribute("aria-label")).toBe("00:00 to 00:30: 46 people");
  });

  it("answers each question in a sentence", () => {
    show(past());
    expect(sentences()).toEqual([
      "164 people came in at Form:at 003: 123 with a ticket bought online and 41 who paid at the door. 8 tickets were never scanned.",
      "£1,982 in all: £1,490 from tickets sold online and £492 at the door.",
      "47% of the 131 tickets were sold in the last 4 days before the night. The best day was Fri 28 Aug, with 24.",
      "The busiest half hour was 00:00 to 00:30, with 46 people. By 00:30, 49% of everyone who came was in.",
      "No earlier night has buyers to compare with: Form:at 003 is the first one sold through the site. The answer appears with the next night.",
    ]);
  });

  it("says a block couldn't be read and still shows the others", () => {
    show({ ...past(), money: null, cameIn: null });
    expect(sentences()[1]).toBe("The money couldn't be read just now.");
    expect(sentences()[3]).toBe("The times people came in couldn't be read just now.");
    expect(screen.queryByRole("list", { name: "People and money at each price" })).toBeNull();
    expect(screen.queryByRole("group", { name: "People let in each half hour" })).toBeNull();
    expect(bars("Tickets paid for each day")).toHaveLength(26);
  });

  it("gives a night with no door numbers no door rows, never zeros", () => {
    const data = past();
    show({ ...data, money: data.money && { ...data.money, door: null } });
    expect(rowsOf("People and money at each price")).toEqual([
      "Online · early £813 · £104",
      "Online · second £1015 · £150",
      "Online · general £12103 · £1,236",
      "At the doornot read",
    ]);
  });
});

describe("NightsPage on a night to come", () => {
  it("asks how the sale is going and nothing about the door", () => {
    show(toCome());
    expect(headings()).toEqual([
      "How is the sale going?",
      "How much money came in?",
      "When were the tickets bought?",
      "Do people repeat between nights?",
      "Orders",
    ]);
    expect(sentences()[0]).toBe(
      "3 tickets sold for Form:at 004, 145 left online. 2 more are held by open checkouts.",
    );
  });

  it("lists each tier sold against its cap", () => {
    show(toCome());
    expect(rowsOf("Tickets sold at each price")).toEqual([
      "early0 of 15",
      "second · 2 held3 of 15",
      "general0 of 120",
    ]);
  });

  it("draws no chart for a sale of one day", () => {
    show(toCome());
    expect(screen.queryByRole("group", { name: "Tickets paid for each day" })).toBeNull();
  });

  it("says the tiers couldn't be read", () => {
    show({ ...toCome(), tiers: null });
    expect(sentences()[0]).toBe("The sale couldn't be read just now.");
    expect(screen.queryByRole("list", { name: "Tickets sold at each price" })).toBeNull();
  });
});

describe("the night picker", () => {
  it("links each night and marks the chosen one", () => {
    show(past());
    const picker = within(screen.getByRole("navigation", { name: "night" }));
    const links = picker.getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["004 · 5 Dec", "/tickets?night=format-004"],
      ["003 · 28 Aug", "/tickets?night=format-003"],
    ]);
    expect(links.map((a) => a.getAttribute("aria-current"))).toEqual([null, "true"]);
  });
});

describe("the orders fold", () => {
  it("keeps the orders out of the page until asked for", async () => {
    const user = userEvent.setup();
    show(toCome());
    expect(screen.queryByText("Morven Bell")).toBeNull();
    const open = screen.getByRole("button", { name: "Show the 5 orders" });
    expect(open.getAttribute("aria-expanded")).toBe("false");
    await user.click(open);
    expect(screen.getByText("Morven Bell")).toBeTruthy();
    const close = screen.getByRole("button", { name: "Hide the orders" });
    expect(close.getAttribute("aria-expanded")).toBe("true");
    await user.click(close);
    expect(screen.queryByText("Morven Bell")).toBeNull();
  });

  it("speaks of one order as one", () => {
    const data = toCome();
    show({ ...data, orders: data.orders?.slice(0, 1) ?? null });
    expect(screen.getByRole("button", { name: "Show the 1 order" })).toBeTruthy();
  });

  it("has words in place of the button when the orders couldn't be read", () => {
    show({ ...toCome(), orders: null });
    expect(screen.queryByRole("button", { name: /orders/ })).toBeNull();
    expect(screen.getByText("The orders couldn't be read just now.")).toBeTruthy();
  });
});

describe("NightsPage with nothing to show", () => {
  it("says so when no night could be read", () => {
    show({ ...toCome(), nights: [], night: null });
    expect(screen.getByText(/couldn't be read/)).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
  });
});
