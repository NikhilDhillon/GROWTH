import { describe, expect, it } from "vitest";

import { exerciseHistory, latestSession, shortAgo, timeAgo } from "@/services/workouts/lastPerformance";
import type { WorkoutSession, WorkoutSet } from "@/types";

const session = (id: number, workout_date: string) => ({ id, workout_date, notes: "", created_at: `${workout_date}T12:00:00Z` }) as WorkoutSession;
const set = (session_id: number, set_number: number, weight: number, reps: number, exercise_id = 1, is_warmup = 0) =>
  ({ id: session_id * 10 + set_number, session_id, exercise_id, set_number, weight, reps, is_warmup, created_at: "" }) as unknown as WorkoutSet;

describe("last performance", () => {
  it("finds the latest earlier session's working sets in order", () => {
    const sessions = [session(1, "2026-10-01"), session(2, "2026-10-20"), session(3, "2026-10-26")];
    const sets = [set(1, 1, 90, 10), set(2, 2, 100, 8), set(2, 1, 100, 9), set(2, 0, 45, 10, 1, 1), set(3, 1, 105, 8), set(2, 1, 50, 12, 2)];
    expect(latestSession({ exerciseId: 1, sessions, sets, before: "2026-10-26" })).toEqual({ date: "2026-10-20", sets: [{ weight: 100, reps: 9 }, { weight: 100, reps: 8 }] });
    expect(latestSession({ exerciseId: 3, sessions, sets, before: "2026-10-26" })).toBeNull();
  });

  it("says how long ago, in words and in short", () => {
    expect([timeAgo("2026-10-26", "2026-10-26"), timeAgo("2026-10-25", "2026-10-26"), timeAgo("2026-10-22", "2026-10-26"), timeAgo("2026-10-01", "2026-10-26")])
      .toEqual(["today", "yesterday", "4 days ago", "3 weeks ago"]);
    expect([shortAgo("2026-10-23", "2026-10-26"), shortAgo("2026-10-05", "2026-10-26"), shortAgo("2026-06-01", "2026-10-26")]).toEqual(["3d", "3w", "4mo"]);
  });

  it("lists every session of an exercise newest first, warm-ups marked, leaving out today's workout", () => {
    const sessions = [session(1, "2026-10-01"), session(2, "2026-10-20"), session(3, "2026-10-26"), { ...session(4, "2026-10-20"), notes: " seat 4 " }];
    const sets = [set(1, 1, 90, 10), set(2, 2, 100, 8), set(2, 1, 100, 9), set(2, 0, 45, 10, 1, 1), set(3, 1, 105, 8), set(4, 1, 95, 7), set(2, 1, 50, 12, 2)];
    const history = exerciseHistory({ exerciseId: 1, sessions, sets, excludeSessionIds: [3] });
    expect(history.map((entry) => [entry.sessionId, entry.date, entry.notes])).toEqual([[4, "2026-10-20", "seat 4"], [2, "2026-10-20", null], [1, "2026-10-01", null]]);
    expect(history[1].sets).toEqual([{ weight: 45, reps: 10, warmup: true }, { weight: 100, reps: 9, warmup: false }, { weight: 100, reps: 8, warmup: false }]);
    expect(exerciseHistory({ exerciseId: 3, sessions, sets })).toEqual([]);
  });
});
