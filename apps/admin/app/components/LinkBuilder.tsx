import { Button, Label } from "@form-at/ui";
import { useState } from "react";
import {
  HAND_TAGS,
  type HandTagName,
  destinations,
  handTag,
  qrPath,
  qrSvg,
  taggedLink,
} from "~/utils/taggedLink";

const inputClass =
  "w-full bg-black border border-grey/30 px-2 py-2 text-white font-mono text-sm focus:border-gold outline-none";

// A printed code is scaled by the designer; 1200px keeps a PNG sharp at
// poster size without a file that is slow to open.
const PNG_SIZE = 1200;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  // After the click has been handled: revoked in the same tick, some
  // browsers drop the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function LinkBuilder() {
  const all = destinations();
  const [path, setPath] = useState("/");
  const [tag, setTag] = useState<HandTagName>("ig-bio");
  const [copied, setCopied] = useState(false);
  const [pngFailed, setPngFailed] = useState(false);

  const link = taggedLink(path, tag);
  const place = handTag(tag);
  const { size, path: qr } = qrPath(link);
  const fileName = `format-qr-${tag}`;
  const groups = [...new Set(all.map((d) => d.group))];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Clipboard refused: the link is on screen to select by hand.
    }
  };

  const downloadSvg = () =>
    download(new Blob([qrSvg(link)], { type: "image/svg+xml" }), `${fileName}.svg`);

  // The SVG drawn onto a canvas. Any step can fail in a browser that won't
  // decode the image or hand back the canvas; the SVG download still works,
  // and the page says so.
  const downloadPng = () => {
    setPngFailed(false);
    const canvas = document.createElement("canvas");
    canvas.width = PNG_SIZE;
    canvas.height = PNG_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setPngFailed(true);
      return;
    }
    const image = new Image();
    image.onerror = () => setPngFailed(true);
    image.onload = () => {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, 0, 0, PNG_SIZE, PNG_SIZE);
      canvas.toBlob((blob) => {
        if (blob) download(blob, `${fileName}.png`);
        else setPngFailed(true);
      }, "image/png");
    };
    image.src = `data:image/svg+xml;utf8,${encodeURIComponent(qrSvg(link))}`;
  };

  const choose = (apply: () => void) => {
    apply();
    setCopied(false);
    setPngFailed(false);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="border border-grey/30 p-4 space-y-4">
        <Label className="text-grey tracking-widest">{"// 1 · where it goes"}</Label>
        <div>
          <label htmlFor="link-destination" className="block text-xs text-grey mb-1">
            page of the site
          </label>
          <select
            id="link-destination"
            value={path}
            onChange={(e) => choose(() => setPath(e.target.value))}
            className={inputClass}
          >
            {groups.map((group) => (
              <optgroup key={group} label={group}>
                {all
                  .filter((d) => d.group === group)
                  .map((d) => (
                    <option key={d.path} value={d.path}>
                      {d.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>

        <Label className="text-grey tracking-widest pt-2">{"// 2 · where you post it"}</Label>
        <div>
          <label htmlFor="link-place" className="block text-xs text-grey mb-1">
            place
          </label>
          <select
            id="link-place"
            value={tag}
            onChange={(e) => {
              const chosen = handTag(e.target.value);
              if (chosen) choose(() => setTag(chosen.tag));
            }}
            className={inputClass}
          >
            {HAND_TAGS.map((t) => (
              <option key={t.tag} value={t.tag}>
                {t.label}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-grey">{place?.where}</p>
        </div>
      </div>

      <div className="border border-grey/30 p-4 space-y-4 text-center">
        <Label className="text-grey tracking-widest">{"// 3 · your link"}</Label>
        <p className="font-mono text-sm text-white break-all" data-testid="tagged-link">
          {link}
        </p>
        <div className="flex justify-center">
          <Button variant="secondary" onClick={copy}>
            {copied ? "copied" : "copy_link"}
          </Button>
        </div>

        <div className="mx-auto w-48 bg-white">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={`QR code for ${link}`}
            shapeRendering="crispEdges"
            className="block w-full"
          >
            <path d={qr} fill="#000" />
          </svg>
        </div>
        <p className="text-xs text-grey">the QR code opens the link above</p>
        <div className="flex justify-center gap-6">
          <Button variant="secondary" onClick={downloadSvg}>
            qr_svg
          </Button>
          <Button variant="secondary" onClick={downloadPng}>
            qr_png
          </Button>
        </div>
        {pngFailed && (
          <p role="alert" className="text-xs text-red-400">
            this browser couldn't make the png: use the svg
          </p>
        )}
      </div>
    </div>
  );
}
