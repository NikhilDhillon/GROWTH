import { describe, expect, it } from "vitest";
import { buildPreviousLogs } from "./logs";

const exercise = { id: 1, name: "Bench Press", primary_muscle: "Chest" } as never;
const sessions = [{ id: 10, workout_date: "2026-12-01" }, { id: 11, workout_date: "2026-12-03" }] as never;
const set = (id: number, session_id: number, set_number: number, weight: number, reps: number, is_warmup = false) =>
  ({ id, session_id, exercise_id: 1, set_number, weight, reps, is_warmup, created_at: "2026-12-01T00:00:00Z" });

describe("buildPreviousLogs", () => {
  it("groups sets by session in set order, newest session first", () => {
    const sets = [set(4, 11, 2, 105, 6), set(1, 10, 1, 95, 8, true), set(3, 11, 1, 100, 8), set(2, 10, 2, 100, 7)] as never;
    const logs = buildPreviousLogs({ exercises: [exercise], sessions, sets, points: [], unitSystem: "lb" });
    expect(logs.map((log) => log.sessionId)).toEqual([11, 10]);
    expect(logs[1].rawSets).toEqual([{ reps: 8, weight: 95, isWarmup: true }, { reps: 7, weight: 100, isWarmup: false }]);
    expect(logs[1].sets[0]).toMatch(/^Warm-up: /);
    expect(logs[0].date).toBe("2026-12-03");
  });

  it("handles thousands of sets quickly", () => {
    const many = Array.from({ length: 4000 }, (_, i) => set(i, 10 + Math.floor(i / 4), (i % 4) + 1, 100, 8));
    const manySessions = Array.from({ length: 1000 }, (_, i) => ({ id: 10 + i, workout_date: "2026-12-01" }));
    const started = Date.now();
    const logs = buildPreviousLogs({ exercises: [exercise], sessions: manySessions as never, sets: many as never, points: [], unitSystem: "lb" });
    expect(logs).toHaveLength(1000);
    expect(Date.now() - started).toBeLessThan(500);
  });
});
