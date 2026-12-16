import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminNav } from "~/components/AdminNav";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useRouterState: () => ({ location: { pathname: "/links" } }),
}));

const hrefs = () => screen.getAllByRole("link").map((a) => a.getAttribute("href"));

describe("AdminNav", () => {
  it("links an admin to the seven sections, the door last", () => {
    render(<AdminNav viewerRole="admin" />);
    expect(hrefs()).toEqual([
      "/dashboard",
      "/sets",
      "/tickets",
      "/people",
      "/notifications",
      "/links",
      "/door",
    ]);
  });

  it("names the sections as the shell names them", () => {
    render(<AdminNav viewerRole="admin" />);
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual([
      "Overview",
      "Music",
      "Nights",
      "People",
      "Push",
      "Links",
      "Door",
    ]);
  });

  it("marks only the section being viewed as the current page", () => {
    render(<AdminNav viewerRole="admin" />);
    const current = screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current"));
    expect(current.map((a) => [a.textContent, a.getAttribute("aria-current")])).toEqual([
      ["Links", "page"],
    ]);
  });

  it("shows a door-only person the door alone", () => {
    render(<AdminNav viewerRole="door" />);
    expect(hrefs()).toEqual(["/door"]);
  });

  it("says who is looking", () => {
    const { unmount } = render(<AdminNav viewerRole="admin" />);
    expect(screen.getByText("team · full access")).toBeTruthy();
    unmount();
    render(<AdminNav viewerRole="door" />);
    expect(screen.getByText("door only")).toBeTruthy();
  });
});
