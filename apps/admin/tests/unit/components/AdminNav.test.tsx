import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminNav } from "~/components/AdminNav";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    className,
    children,
  }: { to: string; className?: string; children: React.ReactNode }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
  useRouterState: () => ({ location: { pathname: "/links" } }),
}));

// Below `sm` a link with `hidden` isn't shown: the phone nav holds only the
// sections used from a phone.
describe("AdminNav", () => {
  it("links an admin to every section, links included", () => {
    render(<AdminNav viewerRole="admin" />);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/dashboard",
      "/notifications",
      "/sets",
      "/door",
      "/tickets",
      "/links",
    ]);
  });

  it("shows door and links on a phone, and hides the rest there", () => {
    render(<AdminNav viewerRole="admin" />);
    const hiddenOnPhone = screen
      .getAllByRole("link")
      .filter((a) => a.className.split(" ").includes("hidden"))
      .map((a) => a.getAttribute("href"));
    expect(hiddenOnPhone).toEqual(["/dashboard", "/notifications", "/sets", "/tickets"]);
  });

  it("shows a door-only person the door alone, with no link to links", () => {
    render(<AdminNav viewerRole="door" />);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/door"]);
  });

  it("marks the section being viewed", () => {
    render(<AdminNav viewerRole="admin" />);
    expect(screen.getByRole("link", { name: /links/ }).className).toContain("text-white");
  });
});
