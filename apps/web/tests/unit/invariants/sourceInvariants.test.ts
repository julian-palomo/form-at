// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Silent-failure rules that no behavioural test can catch cheaply (most from
// AGENTS.md §1), checked on the source text. Each check also runs on a broken copy
// of its file, so a check that can no longer fail is caught too.

const app = resolve(__dirname, "../../../app");
const source = (path: string) => readFileSync(resolve(app, path), "utf8");

/** Lines that aren't comments, so a "never add skipWaiting()" comment doesn't trip its own check. */
const codeLines = (text: string) =>
  text
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join("\n");

/** An immediately-activating worker prunes chunks open tabs still need (offline-and-service-worker.md). */
const callsSkipWaiting = (text: string) => codeLines(text).includes("skipWaiting(");

/** Without it Tailwind strips every packages/ui class (design-system-and-styling.md). */
const UI_SOURCE_LINE = '@source "../../../../packages/ui/src";';
const keepsUiSource = (text: string) => text.includes(UI_SOURCE_LINE);

/**
 * A static import of `module`, over several lines or for side effects only.
 * Only `import type` is exempt: under `verbatimModuleSyntax`,
 * `import { type X } from "…"` still compiles to an import of the module.
 */
const importsStatically = (text: string, module: string) =>
  new RegExp(
    `^import\\s+(?!type\\s)[^;]*?from\\s*["'][^"']*/${module}["']|^import\\s*["'][^"']*/${module}["']`,
    "m",
  ).test(text);

/** The component loads through `import("…")` and nothing imports it statically. */
const staysLazy = (text: string, specifier: string) => {
  const module = specifier.split("/").at(-1) ?? specifier;
  return text.includes(`import("${specifier}")`) && !importsStatically(text, module);
};

/**
 * Reaches for the player's media element or its output: the interface sounds
 * play on an AudioContext of their own, never through the player.
 */
const touchesMediaElement = (text: string) =>
  /HTMLMediaElement|HTMLAudioElement|createMediaElementSource|audioEl\b|registerAudioElement|querySelector\(\s*["']audio/.test(
    codeLines(text),
  );

describe("the interface sounds", () => {
  const files = ["utils/uiSounds.ts", "utils/soundGate.ts", "components/UiSounds.tsx"];

  it.each(files)("%s never touches the player's <audio> element", (file) => {
    expect(touchesMediaElement(source(file))).toBe(false);
  });

  it("the check fails when a sound is routed through a media element", () => {
    const broken = source("utils/uiSounds.ts").replace(
      "output.connect(context.destination);",
      'output.connect(context.destination);\ncontext.createMediaElementSource(document.querySelector("audio"));',
    );
    expect(touchesMediaElement(broken)).toBe(true);
  });
});

describe("app/sw.ts", () => {
  const sw = source("sw.ts");

  it("never calls skipWaiting()", () => {
    expect(callsSkipWaiting(sw)).toBe(false);
  });

  it("the check fails when a call is added", () => {
    expect(
      callsSkipWaiting(sw.replace("clientsClaim();", "clientsClaim();\nself.skipWaiting();")),
    ).toBe(true);
  });
});

describe("app/styles/global.css", () => {
  const css = source("styles/global.css");

  it("keeps the @source line for packages/ui", () => {
    expect(keepsUiSource(css)).toBe(true);
  });

  it("the check fails when the line goes", () => {
    expect(keepsUiSource(css.replace(UI_SOURCE_LINE, ""))).toBe(false);
  });
});

// Each keeps a heavy dependency out of every visitor's main bundle
// (stories.md, data-r2-d1.md).
describe.each([
  ["components/story/StoryFlowHost.tsx", "~/components/story/StoryVideoFlow"],
  ["components/story/StoryFlowHost.tsx", "~/components/story/StoryInstallGate"],
  ["components/djStory/DjStoryHost.tsx", "~/components/djStory/DjStorySheet"],
  ["components/tickets/TicketCard.tsx", "./TicketQr"],
  ["routes/tickets/success.tsx", "~/components/tickets/Celebration"],
])("%s loads %s lazily", (file, specifier) => {
  const text = source(file);
  const name = specifier.split("/").at(-1);

  it("as committed", () => {
    expect(staysLazy(text, specifier)).toBe(true);
  });

  it("the check fails on a static import", () => {
    expect(staysLazy(`import ${name}Static from "${specifier}";\n${text}`, specifier)).toBe(false);
  });

  it("the check fails on a multi-line or inline-type static import", () => {
    expect(staysLazy(`import {\n  ${name},\n} from "${specifier}";\n${text}`, specifier)).toBe(
      false,
    );
    expect(staysLazy(`import { type ${name}Props } from "${specifier}";\n${text}`, specifier)).toBe(
      false,
    );
  });

  it("allows an import type", () => {
    expect(staysLazy(`import type { ${name}Props } from "${specifier}";\n${text}`, specifier)).toBe(
      true,
    );
  });

  it("the check fails when the dynamic import goes", () => {
    expect(staysLazy(text.replace(`import("${specifier}")`, "Promise.resolve(x)"), specifier)).toBe(
      false,
    );
  });
});

// createServerFn can't be invoked in a unit test (see data/sets.test.ts), so
// this is the check that the validator is the real one; parseSetId's own
// behaviour is tested in packages/data.
describe("data/sets.ts", () => {
  const text = source("data/sets.ts");
  const usesParseSetId = (t: string) =>
    /fetchSetForDetailPage = createServerFn\([^)]*\)\s*\.inputValidator\(parseSetId\)/.test(t) &&
    /^import \{ parseSetId \} from "@form-at\/data\/r2Keys";$/m.test(t);

  it("fetchSetForDetailPage validates its input with parseSetId from @form-at/data", () => {
    expect(usesParseSetId(text)).toBe(true);
  });

  it("the check fails on an identity validator", () => {
    expect(
      usesParseSetId(
        text.replace(".inputValidator(parseSetId)", ".inputValidator((id: string) => id)"),
      ),
    ).toBe(false);
  });
});
