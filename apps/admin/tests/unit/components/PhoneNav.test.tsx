import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneNav } from "~/components/PhoneNav";

const location = { pathname: "/dashboard" };

vi.mock("@tanstack/react-router", () => ({
  // jsdom can't follow a link, so the click runs the handler and stops there.
  Link: ({
    to,
    children,
    onClick,
    ...rest
  }: { to: string; children: React.ReactNode; onClick?: () => void }) => (
    <a
      href={to}
      onClick={(event) => {
        event.preventDefault();
        onClick?.();
      }}
      {...rest}
    >
      {children}
    </a>
  ),
  useRouterState: () => ({ location }),
}));

const bar = () => screen.getByRole("navigation", { name: "sections" });
const more = () => screen.getByRole("button", { name: "More" });

describe("PhoneNav", () => {
  beforeEach(() => {
    location.pathname = "/dashboard";
  });

  it("gives an admin a bar with four sections and More", () => {
    render(<PhoneNav viewerRole="admin" />);
    const links = within(bar()).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/dashboard",
      "/sets",
      "/tickets",
      "/door",
    ]);
    expect(more().getAttribute("aria-expanded")).toBe("false");
  });

  it("marks the section being viewed as the current page", () => {
    render(<PhoneNav viewerRole="admin" />);
    const current = within(bar())
      .getAllByRole("link")
      .filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.getAttribute("href"))).toEqual(["/dashboard"]);
    expect(more().getAttribute("aria-current")).toBeNull();
  });

  it("opens a sheet with people, push and links from More, and Escape closes it", async () => {
    const user = userEvent.setup();
    render(<PhoneNav viewerRole="admin" />);
    expect(screen.queryByRole("link", { name: "Push" })).toBeNull();

    await user.click(more());
    expect(more().getAttribute("aria-expanded")).toBe("true");
    const sheet = screen.getByRole("group", { name: "more sections" });
    expect(
      within(sheet)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/people", "/notifications", "/links"]);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "more sections" })).toBeNull();
    expect(more().getAttribute("aria-expanded")).toBe("false");
  });

  it("closes the sheet on a tap outside it and on a choice", async () => {
    const user = userEvent.setup();
    render(<PhoneNav viewerRole="admin" />);
    await user.click(more());
    await user.click(screen.getByTestId("more-scrim"));
    expect(screen.queryByRole("group", { name: "more sections" })).toBeNull();

    await user.click(more());
    await user.click(screen.getByRole("link", { name: "Links" }));
    expect(screen.queryByRole("group", { name: "more sections" })).toBeNull();
  });

  it("marks More on a page that lives behind it, and the page's link in the sheet", async () => {
    const user = userEvent.setup();
    location.pathname = "/links";
    render(<PhoneNav viewerRole="admin" />);
    expect(more().getAttribute("aria-current")).toBe("true");
    expect(
      within(bar())
        .getAllByRole("link")
        .filter((a) => a.getAttribute("aria-current")),
    ).toEqual([]);

    await user.click(more());
    expect(screen.getByRole("link", { name: "Links" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Push" }).getAttribute("aria-current")).toBeNull();
  });

  it("gives a door-only person the door link in the top bar, and no bar or More", () => {
    render(<PhoneNav viewerRole="door" />);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/door"]);
    expect(screen.queryByRole("navigation", { name: "sections" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });
});
