import { describe, expect, it } from "vitest";
import {
  externalReferrerHost,
  isDirect,
  landingOf,
  parseRefTag,
  parseReferrerHost,
  readVisitSource,
} from "~/utils/visitSource";

const OWN = ["formatglasgow.com", "www.formatglasgow.com"];

describe("parseRefTag", () => {
  it("accepts lowercase letters, digits, - and _, up to 32 characters", () => {
    expect(parseRefTag("instagram")).toBe("instagram");
    expect(parseRefTag("wa_group-2")).toBe("wa_group-2");
    expect(parseRefTag("a".repeat(32))).toBe("a".repeat(32));
  });

  it("lowercases a tag", () => {
    expect(parseRefTag("Instagram")).toBe("instagram");
  });

  it.each([undefined, null, 42, "", "a".repeat(33), "insta gram", "a/b", "é", "<script>"])(
    "refuses %j",
    (raw) => {
      expect(parseRefTag(raw)).toBeNull();
    },
  );
});

describe("externalReferrerHost", () => {
  it("keeps only the host of a referrer from another site", () => {
    expect(externalReferrerHost("https://l.instagram.com/?u=https%3A%2F%2Fx&e=abc", OWN)).toBe(
      "l.instagram.com",
    );
    expect(externalReferrerHost("https://WWW.Google.com/search?q=form%3Aat", OWN)).toBe(
      "www.google.com",
    );
  });

  it("is null for the site's own hosts", () => {
    expect(externalReferrerHost("https://formatglasgow.com/sets", OWN)).toBeNull();
    expect(externalReferrerHost("https://www.formatglasgow.com/", OWN)).toBeNull();
  });

  it("treats the site's own host written with a trailing dot as its own", () => {
    expect(externalReferrerHost("https://formatglasgow.com./sets", OWN)).toBeNull();
  });

  it("is null for the payment page a buyer comes back from", () => {
    expect(externalReferrerHost("https://checkout.stripe.com/c/pay/cs_live_abc", OWN)).toBeNull();
  });

  it("is null for an empty or unreadable referrer", () => {
    expect(externalReferrerHost("", OWN)).toBeNull();
    expect(externalReferrerHost("not a url", OWN)).toBeNull();
  });
});

describe("parseReferrerHost", () => {
  it("accepts a bare host", () => {
    expect(parseReferrerHost("l.instagram.com")).toBe("l.instagram.com");
    expect(parseReferrerHost("com.google.android.gm")).toBe("com.google.android.gm");
  });

  it.each([
    undefined,
    null,
    42,
    "",
    "instagram.com/p/abc",
    "https://instagram.com",
    "insta gram.com",
    "a@b.com",
    "x".repeat(101),
  ])("refuses %j", (raw) => {
    expect(parseReferrerHost(raw)).toBeNull();
  });
});

describe("landingOf", () => {
  it.each([
    ["/", "home"],
    ["/sets", "sets"],
    ["/sets/", "sets"],
    ["/sets/set-003-julz-lever", "sets/set-003-julz-lever"],
    ["/djs", "djs"],
    ["/djs/julz-lever", "djs"],
    ["/events", "events"],
    ["/events/format-005", "events"],
    ["/tickets", "tickets"],
    ["/anything-else", "other"],
    ["/api/signal", "other"],
  ])("%s is %s", (pathname, label) => {
    expect(landingOf(pathname)).toBe(label);
  });

  it("never carries a ticket's signed token", () => {
    expect(landingOf("/tickets/eyJ0IjoiYWJjIn0.c2lnbmF0dXJl")).toBe("tickets");
    expect(landingOf("/tickets/success")).toBe("tickets");
  });

  it("drops a set id that isn't shaped like one", () => {
    expect(landingOf("/sets/Some%20Thing")).toBe("sets");
    expect(landingOf(`/sets/${"a".repeat(101)}`)).toBe("sets");
    expect(landingOf("/sets/a/b")).toBe("sets");
  });
});

describe("readVisitSource", () => {
  const base = { referrer: "", navigationType: "navigate", ownHosts: OWN };

  it("reads the tag and the landing from the address", () => {
    expect(
      readVisitSource({ ...base, href: "https://formatglasgow.com/sets?ref=instagram" }),
    ).toEqual({ ref: "instagram", referrerHost: null, landing: "sets" });
  });

  it("reads the referrer's host", () => {
    expect(
      readVisitSource({
        ...base,
        href: "https://formatglasgow.com/",
        referrer: "https://l.instagram.com/?u=x",
      }),
    ).toEqual({ ref: null, referrerHost: "l.instagram.com", landing: "home" });
  });

  it("keeps the host when the tag is invalid", () => {
    expect(
      readVisitSource({
        ...base,
        href: "https://formatglasgow.com/?ref=not%20valid",
        referrer: "https://t.co/abc",
      }),
    ).toEqual({ ref: null, referrerHost: "t.co", landing: "home" });
  });

  it("is a direct arrival with no tag and no referrer at all", () => {
    const direct = readVisitSource({ ...base, href: "https://formatglasgow.com/sets" });
    expect(direct).toEqual({ ref: null, referrerHost: null, landing: "sets" });
    expect(direct && isDirect(direct)).toBe(true);
  });

  it("is a direct arrival when the only tag is invalid and there is no referrer", () => {
    expect(
      readVisitSource({ ...base, href: "https://formatglasgow.com/?ref=not%20valid" }),
    ).toEqual({ ref: null, referrerHost: null, landing: "home" });
  });

  it("keeps the tag when the referrer isn't worth a row", () => {
    expect(
      readVisitSource({
        ...base,
        href: "https://formatglasgow.com/?ref=instagram",
        referrer: "https://formatglasgow.com/sets",
      }),
    ).toEqual({ ref: "instagram", referrerHost: null, landing: "home" });
  });

  it("is not direct when it carries a tag or a host", () => {
    expect(isDirect({ ref: "instagram", referrerHost: null, landing: "home" })).toBe(false);
    expect(isDirect({ ref: null, referrerHost: "t.co", landing: "home" })).toBe(false);
  });

  it("is null with a referrer that isn't worth a row: the site itself, the payment page, not a web address", () => {
    expect(
      readVisitSource({
        ...base,
        href: "https://formatglasgow.com/tickets",
        referrer: "https://checkout.stripe.com/c/pay/x",
      }),
    ).toBeNull();
    expect(
      readVisitSource({ ...base, href: "https://formatglasgow.com/", referrer: "not a url" }),
    ).toBeNull();
    expect(
      readVisitSource({
        ...base,
        href: "https://formatglasgow.com/sets",
        referrer: "https://formatglasgow.com/",
      }),
    ).toBeNull();
  });

  it.each(["reload", "back_forward", "prerender"])(
    "is null for a %s load, which isn't a new arrival",
    (navigationType) => {
      expect(
        readVisitSource({
          ...base,
          navigationType,
          href: "https://formatglasgow.com/?ref=instagram",
        }),
      ).toBeNull();
    },
  );

  it("records when the browser reports no navigation type", () => {
    expect(
      readVisitSource({
        ...base,
        navigationType: undefined,
        href: "https://formatglasgow.com/?ref=instagram",
      }),
    ).toEqual({ ref: "instagram", referrerHost: null, landing: "home" });
  });
});
