import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LinkBuilder } from "~/components/LinkBuilder";
import { qrSvg } from "~/utils/taggedLink";

let clipboard: ReturnType<typeof vi.fn>;

beforeEach(() => {
  clipboard = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    writable: true,
    value: { writeText: clipboard },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const shownLink = () => screen.getByTestId("tagged-link").textContent ?? "";

describe("LinkBuilder", () => {
  it("starts on the home page for the first place on the list", () => {
    render(<LinkBuilder />);
    expect(shownLink()).toBe("https://formatglasgow.com/?ref=ig-bio");
    expect(screen.getByText("The link in the Instagram profile.")).toBeInTheDocument();
  });

  it("shows the link for the page and the place chosen, and says where that place is", async () => {
    const user = userEvent.setup();
    render(<LinkBuilder />);

    await user.selectOptions(screen.getByLabelText("page of the site"), "/events");
    await user.selectOptions(screen.getByLabelText("place"), "qr-poster");

    expect(shownLink()).toBe("https://formatglasgow.com/events?ref=qr-poster");
    expect(screen.getByText("The QR code printed on a poster.")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "QR code for https://formatglasgow.com/events?ref=qr-poster",
      }),
    ).toBeInTheDocument();
  });

  // fireEvent for the taps: userEvent.setup() swaps in its own clipboard.
  it("copies exactly the link shown, says so, and forgets it when the link changes", async () => {
    render(<LinkBuilder />);
    fireEvent.change(screen.getByLabelText("place"), { target: { value: "wa-community" } });

    fireEvent.click(screen.getByRole("button", { name: /copy_link/ }));

    await waitFor(() => expect(screen.getByRole("button", { name: /copied/ })).toBeInTheDocument());
    expect(clipboard).toHaveBeenCalledWith(shownLink());
    expect(clipboard).toHaveBeenCalledWith("https://formatglasgow.com/?ref=wa-community");

    fireEvent.change(screen.getByLabelText("page of the site"), { target: { value: "/sets" } });
    expect(screen.getByRole("button", { name: /copy_link/ })).toBeInTheDocument();
  });

  it("keeps offering copy_link when the clipboard refuses", async () => {
    clipboard.mockRejectedValueOnce(new Error("denied"));
    render(<LinkBuilder />);
    fireEvent.click(screen.getByRole("button", { name: /copy_link/ }));
    await waitFor(() => expect(clipboard).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /copy_link/ })).toBeInTheDocument();
  });

  it("downloads the QR of the link shown as an SVG named for the place", async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: (blob: Blob) => {
        blobs.push(blob);
        return "blob:test";
      },
      revokeObjectURL: () => {},
    });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    render(<LinkBuilder />);
    fireEvent.change(screen.getByLabelText("place"), { target: { value: "qr-sticker" } });

    fireEvent.click(screen.getByRole("button", { name: /qr_svg/ }));

    expect(names).toEqual(["format-qr-qr-sticker.svg"]);
    expect(blobs[0]?.type).toBe("image/svg+xml");
    expect(await blobs[0]?.text()).toBe(qrSvg(shownLink()));
  });
});
