import { Button, Label } from "@form-at/ui";
import { useState } from "react";
import { encode } from "uqr";
import { HAND_TAGS, type HandTagName, destinations, taggedLink } from "~/utils/taggedLink";

const inputClass =
  "w-full bg-black border border-grey/30 px-2 py-2 text-white font-mono text-sm focus:border-gold outline-none";

// The quiet zone the QR spec asks for, in modules.
const QUIET_ZONE = 4;
// A printed code is scaled by the designer; 1200px keeps a PNG sharp at
// poster size without a file that is slow to open.
const PNG_SIZE = 1200;

function qrPath(value: string): { size: number; path: string } {
  const qr = encode(value, { ecc: "M", border: QUIET_ZONE });
  const path = qr.data
    .map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")).join(""))
    .join("");
  return { size: qr.size, path };
}

/** The QR of `value` as a standalone SVG file: black modules on white. */
export function qrSvg(value: string): string {
  const { size, path } = qrPath(value);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function LinkBuilder() {
  const all = destinations();
  const [path, setPath] = useState("/");
  const [tag, setTag] = useState<HandTagName>(HAND_TAGS[0].tag);
  const [copied, setCopied] = useState(false);

  const link = taggedLink(path, tag);
  const place = HAND_TAGS.find((t) => t.tag === tag) ?? HAND_TAGS[0];
  const { size, path: qr } = qrPath(link);
  const fileName = `format-qr-${tag}`;
  const groups = [...new Set(all.map((d) => d.group))];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Clipboard refused: the link is on screen to select by hand.
      setCopied(false);
    }
  };

  const downloadSvg = () =>
    download(new Blob([qrSvg(link)], { type: "image/svg+xml" }), `${fileName}.svg`);

  const downloadPng = () => {
    const canvas = document.createElement("canvas");
    canvas.width = PNG_SIZE;
    canvas.height = PNG_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const image = new Image();
    image.onload = () => {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, 0, 0, PNG_SIZE, PNG_SIZE);
      canvas.toBlob((blob) => blob && download(blob, `${fileName}.png`), "image/png");
    };
    image.src = `data:image/svg+xml;utf8,${encodeURIComponent(qrSvg(link))}`;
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
            onChange={(e) => {
              setPath(e.target.value);
              setCopied(false);
            }}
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
              setTag(e.target.value as HandTagName);
              setCopied(false);
            }}
            className={inputClass}
          >
            {HAND_TAGS.map((t) => (
              <option key={t.tag} value={t.tag}>
                {t.label}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-grey">{place.where}</p>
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

        <div className="mx-auto w-48 bg-white p-0">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={`QR code for ${link}`}
            shapeRendering="crispEdges"
            className="block w-full h-full"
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
      </div>
    </div>
  );
}
