import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LinkBuilder } from "~/components/LinkBuilder";
import { handTag, qrSvg } from "~/utils/taggedLink";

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

// The sentence the tag list gives for a place, so rewording it there doesn't
// fail a test here.
const whereOf = (tag: string) => {
  const where = handTag(tag)?.where;
  if (!where) throw new Error(`no hand tag ${tag}`);
  return where;
};

// What the page hands the browser to download: the files' names and bytes.
function recordDownloads() {
  const blobs: Blob[] = [];
  const names: string[] = [];
  URL.createObjectURL ??= () => "";
  URL.revokeObjectURL ??= () => {};
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return "blob:test";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    names.push(this.download);
  });
  return { blobs, names };
}

// jsdom decodes no images and draws on no canvas: a stand-in image that
// loads or fails as told, and a canvas that hands back a blob or nothing.
function stubPngPath(opts: { imageLoads: boolean; blob: Blob | null }) {
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_: string) {
      queueMicrotask(() => (opts.imageLoads ? this.onload?.() : this.onerror?.()));
    }
  }
  vi.stubGlobal("Image", FakeImage);
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(opts.blob));
  return { drawImage };
}

describe("LinkBuilder", () => {
  it("starts on the home page for the first place on the list", () => {
    render(<LinkBuilder />);
    expect(shownLink()).toBe("https://formatglasgow.com/?ref=ig-bio");
    expect(screen.getByText(whereOf("ig-bio"))).toBeInTheDocument();
  });

  it("shows the link for the page and the place chosen, and says where that place is", async () => {
    const user = userEvent.setup();
    render(<LinkBuilder />);

    await user.selectOptions(screen.getByLabelText("page of the site"), "/events");
    await user.selectOptions(screen.getByLabelText("place"), "qr-poster");

    expect(shownLink()).toBe("https://formatglasgow.com/events?ref=qr-poster");
    expect(screen.getByText(whereOf("qr-poster"))).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "QR code for https://formatglasgow.com/events?ref=qr-poster",
      }),
    ).toBeInTheDocument();
  });

  // fireEvent throughout the clipboard tests: userEvent.setup() swaps in its
  // own clipboard, and the one under test is the page's.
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
    const { blobs, names } = recordDownloads();
    const user = userEvent.setup();
    render(<LinkBuilder />);
    await user.selectOptions(screen.getByLabelText("place"), "qr-sticker");

    await user.click(screen.getByRole("button", { name: /qr_svg/ }));

    expect(names).toEqual(["format-qr-qr-sticker.svg"]);
    expect(blobs[0]?.type).toBe("image/svg+xml");
    expect(await blobs[0]?.text()).toBe(qrSvg(shownLink()));
  });

  it("downloads a 1200px PNG named for the place", async () => {
    const { blobs, names } = recordDownloads();
    const png = new Blob(["png"], { type: "image/png" });
    const { drawImage } = stubPngPath({ imageLoads: true, blob: png });
    const user = userEvent.setup();
    render(<LinkBuilder />);
    await user.selectOptions(screen.getByLabelText("place"), "qr-poster");

    await user.click(screen.getByRole("button", { name: /qr_png/ }));

    await waitFor(() => expect(names).toEqual(["format-qr-qr-poster.png"]));
    expect(blobs[0]).toBe(png);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1200, 1200);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["the image won't load", { imageLoads: false, blob: null }],
    ["the canvas hands back nothing", { imageLoads: true, blob: null }],
  ])("says the PNG couldn't be made when %s, and clears it on the next choice", async (_, opts) => {
    const { names } = recordDownloads();
    stubPngPath(opts);
    const user = userEvent.setup();
    render(<LinkBuilder />);

    await user.click(screen.getByRole("button", { name: /qr_png/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/use the svg/);
    expect(names).toEqual([]);

    await user.selectOptions(screen.getByLabelText("place"), "qr-poster");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
