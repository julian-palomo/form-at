import { expect, it } from "vitest";
import { appVersionFrom } from "../../../scripts/appVersion";

const SHA = "9778026abcdef0123456789abcdef0123456789a";
const OTHER = "41953c3abcdef0123456789abcdef0123456789a";

it("is the commit GitHub Actions is building", () => {
  expect(appVersionFrom({ GITHUB_SHA: SHA })).toBe("9778026");
});

it("is the commit Cloudflare Pages is building, also when both are set", () => {
  expect(appVersionFrom({ CF_PAGES_COMMIT_SHA: OTHER })).toBe("41953c3");
  expect(appVersionFrom({ CF_PAGES_COMMIT_SHA: OTHER, GITHUB_SHA: SHA })).toBe("41953c3");
});

it("is `dev` where neither is set", () => {
  expect(appVersionFrom({})).toBe("dev");
});

it("takes an empty or blank value as not set", () => {
  expect(appVersionFrom({ CF_PAGES_COMMIT_SHA: "", GITHUB_SHA: SHA })).toBe("9778026");
  expect(appVersionFrom({ CF_PAGES_COMMIT_SHA: "  ", GITHUB_SHA: "" })).toBe("dev");
});
