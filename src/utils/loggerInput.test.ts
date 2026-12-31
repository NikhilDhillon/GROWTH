import { describe, expect, it, vi } from "vitest";

import { createPressGate } from "./pressGate";
import { clampStep, parseTyped } from "./typedNumber";
import { finishedWorkoutTitle, workoutTitle } from "./workoutTitle";

describe("typing into a stepper", () => {
  it("reads both decimal marks and waits for a number", () => {
    expect(parseTyped("102.5", false)).toBe(102.5);
    expect(parseTyped("102,5", false)).toBe(102.5);
    expect(parseTyped("102.", false)).toBe(102);
    expect(parseTyped("", false)).toBeNull();
    expect(parseTyped("12a", false)).toBeNull();
    expect(parseTyped("-5", false)).toBeNull();
  });

  it("keeps reps whole and values inside their range", () => {
    expect(parseTyped("7.6", true)).toBe(8);
    expect(clampStep(0, 1, 100)).toBe(1);
    expect(clampStep(12000, 0, 9999)).toBe(9999);
    expect(clampStep(0.1 + 0.2, 0, 10)).toBe(0.3);
  });
});

describe("the Log button", () => {
  it("counts a double tap once, so it can't log twice or skip the rest it started", () => {
    let now = 1000;
    const press = createPressGate(600, () => now);
    const log = vi.fn();
    const skip = vi.fn();
    press(log);
    now += 250;
    press(skip);
    expect(log).toHaveBeenCalledTimes(1);
    expect(skip).not.toHaveBeenCalled();
    now += 600;
    press(skip);
    expect(skip).toHaveBeenCalledTimes(1);
  });
});

describe("workout names", () => {
  it("names a split day after its muscles, not its weekday", () => {
    expect(workoutTitle("Tue", ["Legs", "Shoulders"])).toBe("Legs / Shoulders");
    expect(workoutTitle("Thursday", ["Back"])).toBe("Back");
  });

  it("keeps a real name and always has something to show", () => {
    expect(workoutTitle("Push day", ["Chest"])).toBe("Push day");
    expect(workoutTitle("Tue", [])).toBe("Tue");
    expect(workoutTitle(null, undefined)).toBe("Workout");
  });
});

describe("finishedWorkoutTitle", () => {
  it("names an empty workout by what was trained, not what was scheduled", () => {
    expect(finishedWorkoutTitle("Empty workout", ["Legs", "Shoulders"], ["Chest"])).toBe("Chest");
    expect(finishedWorkoutTitle("Empty workout", [], [])).toBe("Workout");
    expect(finishedWorkoutTitle("Tue", ["Legs", "Shoulders"], ["Legs"])).toBe("Legs / Shoulders");
  });
});
