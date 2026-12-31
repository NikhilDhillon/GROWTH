import { describe, expect, it } from "vitest";
import { lastTimeLine, pendingReps, savedWorkingSets, stackPlateNote, starterExercises } from "@/services/workouts/loggerRows";
import type { WorkoutSet } from "@/types";

const set = (session_id: number, exercise_id: number, is_warmup = false) => ({ session_id, exercise_id, is_warmup, weight: 100, reps: 5 }) as unknown as WorkoutSet;

describe("savedWorkingSets", () => {
  it("counts a saved exercise from the log once the workout only points to it", () => {
    const logged = [set(504, 44, true), set(504, 44), set(504, 44), set(504, 44), set(503, 44)];
    expect(savedWorkingSets({ sessionId: 504, exerciseId: 44, sets: [] }, logged)).toBe(3);
  });
  it("uses the workout's own sets while it has them, so nothing counts twice", () => {
    expect(savedWorkingSets({ sessionId: 504, exerciseId: 44, sets: [{ isWarmup: true }, {}] }, [set(504, 44), set(504, 44)])).toBe(1);
  });
});

describe("pendingReps", () => {
  it("never shows an upcoming set as zero reps when there is something to go on", () => {
    expect(pendingReps([{ reps: 12 }, { reps: 10 }], 1, 12)).toBe(10);
    expect(pendingReps([{ reps: 12 }, { reps: 10 }], 4, 12)).toBe(10);
    expect(pendingReps([], 1, 8)).toBe(8);
  });
});

describe("lastTimeLine", () => {
  it("names each weight once, in the order the sets were done", () => {
    expect(lastTimeLine([{ weight: 205, reps: 7 }, { weight: 205, reps: 6 }, { weight: 205, reps: 5 }], "lb")).toBe("205 lb × 7, 6, 5");
    expect(lastTimeLine([{ weight: 100, reps: 5 }, { weight: 92.5, reps: 8 }, { weight: 92.5, reps: 7 }, { weight: 100, reps: 3 }], "kg")).toBe("100 kg × 5 · 92.5 kg × 8, 7 · 100 kg × 3");
  });
  it("leaves the weight out for bodyweight sets and marks added weight", () => {
    expect(lastTimeLine([{ weight: 0, reps: 12 }, { weight: 0, reps: 10 }], "kg", "alone")).toBe("12, 10 reps");
    expect(lastTimeLine([{ weight: 10, reps: 8 }, { weight: 0, reps: 12 }], "kg", "added")).toBe("+10 kg × 8 · 12 reps");
  });
  it("is empty without sets", () => {
    expect(lastTimeLine([], "lb")).toBeNull();
  });
});

describe("stackPlateNote", () => {
  it("stays quiet unless the machine says how heavy its plates are", () => {
    expect(stackPlateNote(360, null, "lb")).toBeNull();
    expect(stackPlateNote(80, { stackUnit: "lb", increment: 10 }, "lb")).toBe("Plate 8 on the stack");
    expect(stackPlateNote(82.5, { stackUnit: "lb", increment: 10 }, "lb")).toBeNull();
    expect(stackPlateNote(80, { stackUnit: "kg", increment: 10 }, "lb")).toBeNull();
  });
});

describe("starterExercises", () => {
  it("offers known lifts in a sensible order and skips any that are missing", () => {
    expect(starterExercises([{ name: "Arnold Press" }, { name: "Back Squat" }, { name: "Barbell Bench Press" }]).map((item) => item.name)).toEqual(["Barbell Bench Press", "Back Squat"]);
  });
});
