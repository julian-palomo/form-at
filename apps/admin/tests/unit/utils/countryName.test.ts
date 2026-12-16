import { describe, expect, it } from "vitest";
import { countryName } from "~/utils/countryName";

describe("countryName", () => {
  it("names a country in English from its code", () => {
    expect(countryName("GB")).toBe("United Kingdom");
    expect(countryName("ES")).toBe("Spain");
  });

  it("calls a listen with no country Unknown, whichever way it was stored", () => {
    expect(countryName("unknown")).toBe("Unknown");
    expect(countryName("XX")).toBe("Unknown");
  });

  it("names the Tor network, which has no country", () => {
    expect(countryName("T1")).toBe("Tor network");
  });

  it("shows a code it can't name as the code, without throwing", () => {
    expect(countryName("not-a-code")).toBe("not-a-code");
  });
});
