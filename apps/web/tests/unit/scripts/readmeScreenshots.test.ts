import { describe, expect, it } from "vitest";
import { isAllowedRequest, showsSampleData } from "../../../scripts/readmeScreenshots";

// The README capture runs both apps under `vite dev` and lets a page reach
// only the two dev servers and the public CDN. Anything else, the Cloudflare
// Web Analytics beacon above all, would turn a capture into a counted visit.

describe("isAllowedRequest", () => {
  it("lets the dev servers through, on any port", () => {
    expect(isAllowedRequest("http://localhost:4180/sets")).toBe(true);
    expect(isAllowedRequest("http://localhost:4181/dashboard")).toBe(true);
    expect(isAllowedRequest("http://127.0.0.1:4180/@vite/client")).toBe(true);
  });

  it("lets the public CDN through, for peaks and artwork", () => {
    expect(isAllowedRequest("https://cdn.formatglasgow.com/sets/x/peaks.json")).toBe(true);
  });

  it("blocks the analytics beacon", () => {
    expect(isAllowedRequest("https://static.cloudflareinsights.com/beacon.min.js")).toBe(false);
    expect(isAllowedRequest("https://cloudflareinsights.com/cdn-cgi/rum")).toBe(false);
  });

  it("blocks every other host, the production site included", () => {
    expect(isAllowedRequest("https://formatglasgow.com/")).toBe(false);
    expect(isAllowedRequest("https://evil.example/cdn.formatglasgow.com")).toBe(false);
    expect(isAllowedRequest("https://cdn.formatglasgow.com.evil.example/")).toBe(false);
  });

  it("lets data and blob addresses through, which never leave the browser", () => {
    expect(isAllowedRequest("data:image/png;base64,AAAA")).toBe(true);
    expect(isAllowedRequest("blob:http://localhost:4180/1234")).toBe(true);
  });

  it("blocks what isn't an address", () => {
    expect(isAllowedRequest("not a url")).toBe(false);
  });
});

describe("showsSampleData", () => {
  it("is true when the page shows the sample data marker", () => {
    expect(showsSampleData("Nights\nsample data\n004 · 5 Dec")).toBe(true);
  });

  it("is false when the marker is missing, so a capture of real figures stops", () => {
    expect(showsSampleData("Nights\n004 · 5 Dec\n3 tickets sold")).toBe(false);
  });

  it("ignores case and spacing, as the page's text may wrap", () => {
    expect(showsSampleData("SAMPLE   DATA")).toBe(true);
    expect(showsSampleData("sample\ndata")).toBe(true);
  });
});
