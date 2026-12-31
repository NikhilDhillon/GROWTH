import { describe, expect, it } from "vitest";
import type { ExerciseScorePoint } from "@/types";
import { consistency, liftChanges, periodSeries, periodWindow, pointsChangePercent, recordsBetween, repMaxes, sessionCount } from "./hybridProgressData";

const point = (exerciseId: number, sessionId: number, date: string, e1RM: number, score = 50): ExerciseScorePoint => ({
  exerciseId, sessionId, exerciseName: `Lift ${exerciseId}`, date, estimated1RM: e1RM, performancePoints: score, failureVolume: 0, fatigueResistance: 1,
  normalizedStrength: 0, normalizedVolume: 0, normalizedResistance: 0, score, volume: 0, topSet: 0, workingSets: [], comparisonKey: "k", metricVersion: "v"
});

describe("Progress numbers", () => {
  const window = periodWindow(30, "2026-12-20");
  const points = [
    point(1, 1, "2026-11-01", 200, 40), point(1, 2, "2026-12-01", 210, 44), point(1, 3, "2026-12-15", 218, 46),
    point(2, 4, "2026-11-10", 300, 60), point(2, 5, "2026-12-10", 295, 58)
  ];
  it("lines up the period and the one before", () => {
    expect(window).toEqual({ start: "2026-11-21", end: "2026-12-20", previousStart: "2026-10-22", previousEnd: "2026-11-20" });
  });
  it("compares each main lift's best with the period before", () => {
    expect(liftChanges(points, window).map((lift) => [lift.exerciseId, lift.change])).toEqual([[1, 18], [2, -5]]);
  });
  it("compares average points and counts sessions", () => {
    expect(pointsChangePercent(points, window)).toBeCloseTo(((44 + 46 + 58) / 3 / 50 - 1) * 100);
    expect(sessionCount(points, window.start, window.end)).toBe(3);
    expect(periodSeries(points, window).current.map((item) => item.date)).toEqual(["2026-12-01", "2026-12-10", "2026-12-15"]);
  });
  it("lists new bests in the range, newest first", () => {
    expect(recordsBetween(points, window.start, window.end).map((row) => [row.sessionId, row.gain])).toEqual([[3, 8], [2, 10]]);
  });
  it("counts the week streak and sessions per week", () => {
    const result = consistency(["2026-12-20", "2026-12-15", "2026-12-08", "2026-11-20"], "2026-12-20", 30);
    // Dec 20 is a Sunday: this week (15, 20) and last (8) are trained; the week of Nov 30 is not.
    expect(result.streakWeeks).toBe(2);
    // Nov 20 falls just before the 30 days.
    expect(result.perWeek).toBeCloseTo(3 / 30 * 7);
  });
});

describe("Rep maxes", () => {
  const set = (id: number, session: number, reps: number, weight: number, warm = false) => ({ id, session_id: session, exercise_id: 1, set_number: id, reps, weight, is_warmup: warm, created_at: "" });
  it("keeps the heaviest set for at least each rep count, ignoring warm-ups", () => {
    const dates = new Map([[1, "2026-12-01"], [2, "2026-12-08"]]);
    const row = repMaxes([set(1, 1, 5, 200), set(2, 1, 1, 315, true), set(3, 2, 3, 225), set(4, 2, 10, 135)], dates).get(1)!;
    expect(row.map((best) => best?.weight ?? null)).toEqual([225, 225, 200, 135, 135]);
    expect(row[2]).toEqual({ reps: 5, weight: 200, date: "2026-12-01" });
  });
});
