import { describe, expect, it } from "vitest";
import { createListenClock } from "~/player/listenClock";

// Both clocks move together unless a test says otherwise.
const at = (seconds: number) => ({ wall: 1_000_000 + seconds * 1000, steady: seconds * 1000 });

describe("createListenClock", () => {
  it("counts the audio that played", () => {
    const clock = createListenClock();
    clock.play(0, at(0));
    clock.time(10, at(10));
    clock.time(25.5, at(25.5));
    expect(clock.seconds()).toBeCloseTo(25.5);
  });

  it("counts nothing before play, and nothing after a stop", () => {
    const clock = createListenClock();
    clock.time(10, at(10));
    clock.play(10, at(10));
    clock.time(20, at(20));
    clock.stop(22, at(22));
    clock.time(40, at(40));
    expect(clock.seconds()).toBeCloseTo(12);
  });

  it("counts nothing for a pause, however long", () => {
    const clock = createListenClock();
    clock.play(0, at(0));
    clock.stop(30, at(30));
    clock.play(30, at(600));
    clock.time(40, at(610));
    expect(clock.seconds()).toBeCloseTo(40);
  });

  it("counts nothing while the set is stalled", () => {
    const clock = createListenClock();
    clock.play(0, at(0));
    clock.time(10, at(10));
    clock.time(10, at(300));
    clock.time(10, at(900));
    clock.time(15, at(905));
    expect(clock.seconds()).toBeCloseTo(15);
  });

  it("counts nothing for a seek, forward or back", () => {
    const clock = createListenClock();
    clock.play(0, at(0));
    clock.time(10, at(10));
    clock.seek(3000, at(10));
    clock.time(3005, at(15));
    clock.seek(60, at(15));
    clock.time(70, at(25));
    expect(clock.seconds()).toBeCloseTo(25);
  });

  it("never counts more than the time that passed, when a seek goes unannounced", () => {
    const clock = createListenClock();
    clock.play(0, at(0));
    clock.time(10, at(10));
    clock.time(3000, at(12));
    expect(clock.seconds()).toBeCloseTo(12.5);
  });

  it("counts nothing when the position goes back with no seek", () => {
    const clock = createListenClock();
    clock.play(100, at(0));
    clock.time(90, at(5));
    clock.time(95, at(10));
    expect(clock.seconds()).toBeCloseTo(5);
  });

  it("counts a late step whole, when a hidden page reports once in two minutes", () => {
    const clock = createListenClock();
    clock.play(0, at(0));
    clock.time(120, at(120));
    expect(clock.seconds()).toBeCloseTo(120);
  });

  it("counts what played while the steady clock slept", () => {
    const clock = createListenClock();
    clock.play(0, { wall: 0, steady: 0 });
    clock.time(300, { wall: 300_000, steady: 4_000 });
    expect(clock.seconds()).toBeCloseTo(300);
  });

  it("counts what played when the wall clock was set back meanwhile", () => {
    const clock = createListenClock();
    clock.play(0, { wall: 5_000_000, steady: 0 });
    clock.time(60, { wall: 1_000, steady: 60_000 });
    expect(clock.seconds()).toBeCloseTo(60);
  });

  it("counts up to the position a stop names", () => {
    const clock = createListenClock();
    clock.play(0, at(0));
    clock.time(10, at(10));
    clock.stop(14, at(14));
    expect(clock.seconds()).toBeCloseTo(14);
  });

  it("ignores a position that isn't a number", () => {
    const clock = createListenClock();
    clock.play(0, at(0));
    clock.time(Number.NaN, at(5));
    clock.time(10, at(10));
    expect(clock.seconds()).toBeCloseTo(10);
  });
});
