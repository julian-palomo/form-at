import { describe, expect, it } from "vitest";
import { durationToSeconds } from "~/utils/duration";

describe("durationToSeconds", () => {
  it("reads hours, minutes and seconds", () => {
    expect(durationToSeconds("1:31:55")).toBe(5515);
  });

  it("reads minutes and seconds", () => {
    expect(durationToSeconds("45:18")).toBe(2718);
  });

  it.each([undefined, "", "90 min", "1:2:3:4", "1:xx", "0:00"])("is null for %s", (value) => {
    expect(durationToSeconds(value)).toBeNull();
  });
});
