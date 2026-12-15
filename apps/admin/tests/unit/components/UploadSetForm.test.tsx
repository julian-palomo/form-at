import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UploadSetForm } from "~/components/UploadSetForm";
import { readFinePeaksFile, readMp3Encoding } from "~/utils/validateUpload";

// Set-upload feature. File validity (peaks/artwork/audio decode) is
// covered directly in validateUpload.test.ts — mocked here so this test
// stays focused on the submit SEQUENCE: presign → 4 PUTs (in order) →
// create. `fetch()` has no upload-progress API, so the 4 PUTs go through
// `XMLHttpRequest` (uploadWithProgress.ts) — this repo had no XHR mock
// harness before this PR; the small fake class below is that harness.
vi.mock("~/utils/validateUpload", () => ({
  validatePeaksFile: vi.fn().mockResolvedValue(true),
  validateArtworkFile: vi.fn().mockResolvedValue(true),
  readAudioDuration: vi.fn().mockResolvedValue(2718),
  readFinePeaksFile: vi.fn().mockResolvedValue({ ok: true, seconds: 2718 }),
  readMp3Encoding: vi.fn().mockResolvedValue("cbr"),
  FINE_PEAKS_DURATION_TOLERANCE_SECONDS: 1,
}));

class FakeXHR {
  static instances: FakeXHR[] = [];
  method = "";
  url = "";
  upload: {
    onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
  } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 200;

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  send() {
    FakeXHR.instances.push(this);
    queueMicrotask(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 1 });
      this.onload?.();
    });
  }
}

async function fillAndSelectFiles() {
  const user = userEvent.setup();
  render(<UploadSetForm onCreated={vi.fn()} />);

  await user.type(screen.getByLabelText("title"), "Form:at 003");
  await user.type(screen.getByLabelText("artist"), "New Artist");
  fireEvent.change(screen.getByLabelText("date"), { target: { value: "2026-09-01" } });
  await user.selectOptions(screen.getByLabelText(/^dj/i), "til");

  await user.upload(
    screen.getByLabelText(/audio \(mp3\)/i),
    new File(["a"], "set.mp3", { type: "audio/mpeg" }),
  );
  await user.upload(
    screen.getByLabelText(/artwork \(jpg\/png\)/i),
    new File(["b"], "artwork.jpg", { type: "image/jpeg" }),
  );
  await user.upload(
    screen.getByLabelText(/peaks \(json\)/i),
    new File(["c"], "peaks.json", { type: "application/json" }),
  );
  await user.upload(
    screen.getByLabelText(/fine peaks/i),
    new File(["d"], "set.peaks-fine.bin", { type: "application/octet-stream" }),
  );

  await waitFor(() => expect(screen.getByText("upload")).not.toBeDisabled());
  return user;
}

describe("UploadSetForm — submit sequence", () => {
  beforeEach(() => {
    FakeXHR.instances = [];
    vi.stubGlobal("XMLHttpRequest", FakeXHR);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("presigns, PUTs audio/artwork/peaks/fine peaks in that order, then creates — success screen shows the id", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/sets-presign") {
        return new Response(
          JSON.stringify({
            version: "vmfzx1a2b-4c5d",
            audioUploadUrl: "https://r2.example.com/audio",
            artworkUploadUrl: "https://r2.example.com/artwork",
            peaksUploadUrl: "https://r2.example.com/peaks",
            finePeaksUploadUrl: "https://r2.example.com/fine-peaks",
          }),
          { status: 200 },
        );
      }
      if (url === "/api/sets") {
        return new Response(JSON.stringify({ id: "set-003-new-artist" }), { status: 201 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = await fillAndSelectFiles();

    await user.click(screen.getByText("upload"));
    await user.click(screen.getByRole("button", { name: "confirm upload" }));

    await waitFor(() => expect(screen.getByText(/upload_complete/)).toBeInTheDocument());

    expect(FakeXHR.instances.map((x) => x.url)).toEqual([
      "https://r2.example.com/audio",
      "https://r2.example.com/artwork",
      "https://r2.example.com/peaks",
      "https://r2.example.com/fine-peaks",
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/sets-presign",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/sets",
      expect.objectContaining({ method: "POST" }),
    );
    // Create gets the folder the files went to, from presign, so the row's
    // URLs point at this upload's version and never at a previous one.
    const createCall = fetchMock.mock.calls.find(([url]) => url === "/api/sets");
    expect(JSON.parse(String(createCall?.[1]?.body))).toMatchObject({ version: "vmfzx1a2b-4c5d" });
  });

  it("shows an id-conflict error and does NOT attempt any PUT when presign returns 409", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);

    const user = await fillAndSelectFiles();
    await user.click(screen.getByText("upload"));
    await user.click(screen.getByRole("button", { name: "confirm upload" }));

    await waitFor(() => expect(screen.getByText(/already taken/i)).toBeInTheDocument());
    expect(FakeXHR.instances).toHaveLength(0);
  });

  // The server-side R2-existence check surfaces as a 422 from
  // /api/sets — locks that the form shows a message distinct from the
  // generic "saving the set failed" one, so an admin isn't left guessing
  // whether to re-upload or just retry the save.
  it("shows a files-not-found error when create returns 422 after all 4 PUTs succeeded", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/sets-presign") {
        return new Response(
          JSON.stringify({
            audioUploadUrl: "https://r2.example.com/audio",
            artworkUploadUrl: "https://r2.example.com/artwork",
            peaksUploadUrl: "https://r2.example.com/peaks",
            finePeaksUploadUrl: "https://r2.example.com/fine-peaks",
          }),
          { status: 200 },
        );
      }
      if (url === "/api/sets") {
        return new Response(null, { status: 422 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = await fillAndSelectFiles();
    await user.click(screen.getByText("upload"));
    await user.click(screen.getByRole("button", { name: "confirm upload" }));

    await waitFor(() => expect(screen.getByText(/couldn't be found on R2/i)).toBeInTheDocument());
    expect(FakeXHR.instances).toHaveLength(4);
  });
});

// docs/TECH_DEBT.md item 28c: a typed duration shorter than the real audio makes
// every full listen of that set look like it exceeds
// maxListenedSecondsForDuration (apps/web `~/utils/playTracking.ts`) and get
// silently rejected. readAudioDuration is mocked to 2718s ("45:18") above —
// fillAndSelectFiles's auto-fill already exercises the matching case.
describe("UploadSetForm — duration mismatch guard", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("disables upload and shows an error when the typed duration doesn't match the decoded audio", async () => {
    const user = await fillAndSelectFiles();

    await user.clear(screen.getByLabelText("duration"));
    await user.type(screen.getByLabelText("duration"), "10:00");

    expect(screen.getByText("upload")).toBeDisabled();
    expect(screen.getByText(/doesn't match the audio file's real length/i)).toBeInTheDocument();
  });

  it("re-enables upload once the typed duration is corrected back within tolerance", async () => {
    const user = await fillAndSelectFiles();

    await user.clear(screen.getByLabelText("duration"));
    await user.type(screen.getByLabelText("duration"), "10:00");
    expect(screen.getByText("upload")).toBeDisabled();

    await user.clear(screen.getByLabelText("duration"));
    await user.type(screen.getByLabelText("duration"), "45:18");

    await waitFor(() => expect(screen.getByText("upload")).not.toBeDisabled());
  });
});

// A set can be uploaded for an artist with no Form:at DJ profile yet (a
// Seafield Sound guest, say) — requiring djId would make that upload
// impossible without first adding them to djs.ts and deploying, exactly the
// deploy-to-upload coupling this feature exists to avoid.
describe("UploadSetForm — dj is optional", () => {
  it("enables upload with no dj selected at all", async () => {
    const user = userEvent.setup();
    render(<UploadSetForm onCreated={vi.fn()} />);

    await user.type(screen.getByLabelText("title"), "Seafield Sound 2026");
    await user.type(screen.getByLabelText("artist"), "Rushford");
    fireEvent.change(screen.getByLabelText("date"), { target: { value: "2026-07-24" } });
    await user.upload(
      screen.getByLabelText(/audio \(mp3\)/i),
      new File(["a"], "set.mp3", { type: "audio/mpeg" }),
    );
    await user.upload(
      screen.getByLabelText(/artwork \(jpg\/png\)/i),
      new File(["b"], "artwork.jpg", { type: "image/jpeg" }),
    );
    await user.upload(
      screen.getByLabelText(/peaks \(json\)/i),
      new File(["c"], "peaks.json", { type: "application/json" }),
    );
    await user.upload(
      screen.getByLabelText(/fine peaks/i),
      new File(["d"], "set.peaks-fine.bin", { type: "application/octet-stream" }),
    );

    await waitFor(() => expect(screen.getByText("upload")).not.toBeDisabled());
  });
});

// A fine-peaks file from a different MP3 would draw another set's waveform
// in the Story picker, so the form compares its length with the audio's.
describe("UploadSetForm — fine peaks guard", () => {
  it("disables upload when the fine-peaks file covers a different length than the audio", async () => {
    const user = await fillAndSelectFiles();
    vi.mocked(readFinePeaksFile).mockResolvedValueOnce({ ok: true, seconds: 3600 });

    await user.upload(
      screen.getByLabelText(/fine peaks/i),
      new File(["e"], "other.peaks-fine.bin", { type: "application/octet-stream" }),
    );

    await waitFor(() => expect(screen.getByText("upload")).toBeDisabled());
    expect(screen.getByText(/generated from a different/i)).toBeInTheDocument();
  });

  it("disables upload and says why when the file doesn't decode", async () => {
    const user = await fillAndSelectFiles();
    vi.mocked(readFinePeaksFile).mockResolvedValueOnce({ ok: false, reason: "not FPKS" });

    await user.upload(
      screen.getByLabelText(/fine peaks/i),
      new File(["{}"], "broken.peaks-fine.bin", { type: "application/octet-stream" }),
    );

    await waitFor(() => expect(screen.getByText("upload")).toBeDisabled());
    expect(screen.getByText(/not FPKS/)).toBeInTheDocument();
  });
});

// The Story video can only clip a CBR file, so anything else gets a warning
// under the audio field; it never blocks the upload.
describe("UploadSetForm — constant bitrate warning", () => {
  it("says nothing about a CBR file", async () => {
    await fillAndSelectFiles();
    expect(screen.queryByText(/isn't marked constant bitrate/i)).not.toBeInTheDocument();
  });

  it("warns about a VBR file and still allows the upload", async () => {
    vi.mocked(readMp3Encoding).mockResolvedValueOnce("vbr");
    await fillAndSelectFiles();

    expect(await screen.findByText(/isn't marked constant bitrate/i)).toBeInTheDocument();
    expect(screen.getByText("upload")).not.toBeDisabled();
  });
});
