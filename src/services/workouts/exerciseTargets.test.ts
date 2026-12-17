import { describe, expect, it } from "vitest";

import { exerciseTargetSummary, formatRepRange, formatRestTarget, normalizeExerciseTargets, sameExerciseTargets, withTargetSetCount } from "@/services/workouts/exerciseTargets";
import { isPlannedSuggestion } from "@/services/workouts/setCapture";
import type { LoggedSetDraft } from "@/types";

describe("exercise targets", () => {
  it("keep valid values and drop missing, malformed or out-of-range ones", () => {
    expect(normalizeExerciseTargets({ sets: 4, repsMin: 5, repsMax: 8, restSeconds: 180, note: "  start around 145–150 lb  " }))
      .toEqual({ sets: 4, repsMin: 5, repsMax: 8, restSeconds: 180, note: "start around 145–150 lb" });
    expect(normalizeExerciseTargets({ sets: 0, repsMin: 2.5, repsMax: "8", restSeconds: 5, note: "   " })).toEqual({});
    expect(normalizeExerciseTargets({ exerciseId: 1, machineProfileId: null })).toEqual({});
    expect(normalizeExerciseTargets(null)).toEqual({});
    expect(normalizeExerciseTargets({ note: "x".repeat(400) }).note).toHaveLength(280);
  });

  it("put a reversed rep range the right way round", () => {
    expect(normalizeExerciseTargets({ repsMin: 10, repsMax: 6 })).toEqual({ repsMin: 6, repsMax: 10 });
  });

  it("compare by their valid values", () => {
    expect(sameExerciseTargets({ sets: 3, note: "a" }, { sets: 3, note: " a " })).toBe(true);
    expect(sameExerciseTargets({ sets: 3 }, { sets: 4 })).toBe(false);
    expect(sameExerciseTargets({}, { restSeconds: 90 })).toBe(false);
  });

  it("read as one line under the exercise name", () => {
    expect(exerciseTargetSummary({ sets: 4, repsMin: 5, repsMax: 8, restSeconds: 180 })).toBe("4 × 5–8 reps · 3 min rest");
    expect(exerciseTargetSummary({ sets: 2, repsMin: 10, repsMax: 15, restSeconds: 90 })).toBe("2 × 10–15 reps · 90 s rest");
    expect(exerciseTargetSummary({ sets: 3 })).toBe("3 sets");
    expect(exerciseTargetSummary({ repsMin: 8, repsMax: 8 })).toBe("8 reps");
    expect(exerciseTargetSummary({ note: "only a note" })).toBeNull();
    expect(exerciseTargetSummary(undefined)).toBeNull();
    expect(formatRepRange({ repsMin: 12 })).toBe("12+ reps");
    expect(formatRepRange({ repsMax: 12 })).toBe("up to 12 reps");
    expect(formatRestTarget(150)).toBe("2.5 min");
    expect(formatRestTarget(45)).toBe("45 s");
  });
});

describe("planned set count", () => {
  const warmup: LoggedSetDraft = { reps: "10", weight: "95", isWarmup: true };
  const working = (weight: string): LoggedSetDraft => ({ reps: "6", weight });

  it("adds rows that repeat the last working suggestion", () => {
    const rows = withTargetSetCount([warmup, working("145"), working("150")], 4);
    expect(rows.map((set) => [set.weight, Boolean(set.isWarmup)])).toEqual([["95", true], ["145", false], ["150", false], ["150", false], ["150", false]]);
    expect(isPlannedSuggestion(rows[4])).toBe(true);
  });

  it("drops extra working rows from the end and keeps warm-ups", () => {
    const rows = withTargetSetCount([working("145"), warmup, working("150"), working("155")], 2);
    expect(rows).toEqual([working("145"), warmup, working("150")]);
  });

  it("starts empty rows when there is nothing to repeat, and leaves rows alone without a target", () => {
    expect(withTargetSetCount([], 2)).toEqual([{ reps: "", weight: "" }, { reps: "", weight: "" }]);
    const rows = [working("145"), working("150"), working("155")];
    expect(withTargetSetCount(rows, undefined)).toEqual(rows);
    expect(withTargetSetCount(rows, 3)).toEqual(rows);
  });
});
