import { describe, expect, it } from "vitest";

import type { Workout } from "@/domain/types";
import type { PreviousLog } from "@/utils/logs";
import { weightToStorageUnit } from "@/utils/units";
import { buildHistoryRows, groupByWeek, keepUntouchedWeights, setsLine, shortLoad, weekTitle } from "./historyModel";

const log = (sessionId: number, date: string, exerciseId = 1): PreviousLog => ({
  sessionId, date, exerciseId, exerciseName: "Back Squat", sets: [], loadType: "external", score: 0,
  rawSets: [{ weight: 45, reps: 10, isWarmup: true }, { weight: 200, reps: 5, isWarmup: false }]
});
const workout = (id: string, entryIds: number[], over: Partial<Workout> = {}): Workout => ({
  id, kind: "guided", status: "completed", entryIds, workoutDate: "2026-12-22", startedAt: "2026-12-22T10:00:00Z", finishedAt: "2026-12-22T10:52:00Z",
  label: "Tue", notes: null, templateId: null, scheduledDayId: null, plannedMuscles: ["Legs"], scheduleChanges: [], ...over
});
const standalone = (sessionId: number, date: string) => workout(`session:${sessionId}`, [sessionId], { kind: "standalone", workoutDate: date, startedAt: null, finishedAt: null, label: null, plannedMuscles: [] });
const build = (workouts: Workout[], logs: PreviousLog[]) => buildHistoryRows({ workouts, logs, records: (id) => id === 1, muscleOf: (id) => id === 1 ? "Legs" : "Chest" });

describe("buildHistoryRows", () => {
  it("names a split day by its muscles and leaves warm-ups out of the numbers", () => {
    expect(build([workout("w1", [1])], [log(1, "2026-12-22")])[0]).toMatchObject({ workoutId: "w1", title: "Legs", minutes: 52, sets: 1, volumeLb: 1000, records: 1, active: false });
  });

  it("puts exercises logged on their own that day on one line, apart from that day's workout", () => {
    const rows = build([workout("w1", [1]), standalone(2, "2026-12-22"), standalone(3, "2026-12-22"), standalone(4, "2026-12-20")],
      [log(1, "2026-12-22"), log(2, "2026-12-22"), log(3, "2026-12-22", 2), log(4, "2026-12-20")]);
    expect(rows.map((row) => row.workoutId)).toEqual(["w1", "day:2026-12-22", "session:4"]);
    expect(rows[1]).toMatchObject({ title: "Legs / Chest", exercises: 2, minutes: null });
  });

  it("opens an exercise logged on its own by its saved id, and names it", () => {
    const saved = { ...standalone(5, "2026-12-22"), id: "0b9c1c1e-0000-4000-8000-000000000001" };
    expect(build([saved], [log(5, "2026-12-22")])[0]).toMatchObject({ workoutId: saved.id, title: "Back Squat" });
  });

  it("lists the workout in progress first and never invents a duration", () => {
    const rows = build([workout("w1", [1]), workout("w2", [], { status: "active", finishedAt: null })], [log(1, "2026-12-22")]);
    expect(rows[0]).toMatchObject({ workoutId: "w2", active: true, minutes: null });
  });
});

describe("weeks", () => {
  const today = "2026-12-22";
  it("groups Monday to Sunday", () => {
    const rows = build([standalone(1, "2026-12-21"), standalone(2, "2026-12-20"), standalone(3, "2026-12-14")], [log(1, "2026-12-21"), log(2, "2026-12-20"), log(3, "2026-12-14")]);
    expect(groupByWeek(rows).map(([start, items]) => [start, items.length])).toEqual([["2026-12-21", 1], ["2026-12-14", 2]]);
  });
  it("names them", () => {
    expect(weekTitle("2026-12-21", today)).toBe("This week");
    expect(weekTitle("2026-12-14", today)).toBe("Last week");
    expect(weekTitle("2026-12-07", today)).toBe("Dec 7 – 13");
    expect(weekTitle("2026-11-30", today)).toBe("Nov 30 – Dec 6");
    expect(weekTitle("2025-12-01", today)).toBe("Dec 1 – 7, 2025");
    expect(weekTitle(null, today)).toBe("No date");
  });
});

describe("loads", () => {
  it("says bodyweight rather than zero", () => {
    expect(shortLoad(0, "bodyweight_plus_load", "lb")).toBe("BW");
    expect(shortLoad(25, "bodyweight_plus_load", "lb")).toBe("BW + 25");
    expect(shortLoad(40, "bodyweight_minus_assistance", "lb")).toBe("BW − 40");
  });
  it("says a repeated load once", () => {
    expect(setsLine([{ weight: 45, reps: 10, isWarmup: true }, { weight: 215, reps: 8, isWarmup: false }, { weight: 215, reps: 6, isWarmup: false }, { weight: 205, reps: 8, isWarmup: false }], "external", "lb"))
      .toBe("215 × 8, 6 · 205 × 8");
  });
});

describe("keepUntouchedWeights", () => {
  const draft = (weight: string) => ({ weight, reps: "8", isWarmup: false });
  it("saves only the retyped weight and leaves the rest exactly as stored", () => {
    const kept = keepUntouchedWeights([draft("83.9"), draft("90")], [{ weight: 185 }, { weight: 185 }], "kg");
    expect(weightToStorageUnit(Number(kept[0].weight), "kg")).toBeCloseTo(185, 9);
    expect(kept[1].weight).toBe("90");
  });
  it("still finds the original after an earlier set is removed", () => {
    expect(keepUntouchedWeights([draft("205")], [{ weight: 185 }, { weight: 205 }], "lb")[0].weight).toBe("205");
  });
});
