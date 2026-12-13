import { expect, it } from "vitest";
import type { ExerciseScorePoint, TrainingSplitDay } from "@/types";
import { bestE1RM, mainLifts, sparkPath, trainingDayPosition, weekSegments } from "./ironHomeData";

const days: TrainingSplitDay[] = [
  { key: "mon", label: "Monday", muscles: ["Chest"] }, { key: "tue", label: "Tuesday", muscles: ["Back"] },
  { key: "wed", label: "Wednesday", muscles: [] }, { key: "thu", label: "Thursday", muscles: ["Legs"] },
  { key: "fri", label: "Friday", muscles: ["Chest"] }, { key: "sat", label: "Saturday", muscles: [] },
  { key: "sun", label: "Sunday", muscles: [] }
];
const point = (exerciseId: number, date: string, estimated1RM: number, sessionId = 1) => ({ exerciseId, exerciseName: `Lift ${exerciseId}`, date, estimated1RM, sessionId } as ExerciseScorePoint);

it("draws this week from logged dates, with today and planned days", () => {
  // 2026-12-10 is a Thursday.
  const week = weekSegments(days, new Set(["2026-12-07", "2026-12-08"]), "2026-12-10");
  expect(week.map((day) => day.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  expect(week.map((day) => day.state)).toEqual(["trained", "trained", "rest", "today", "planned", "rest", "rest"]);
});

it("counts today among the training days", () => {
  expect(trainingDayPosition(days, "thu")).toEqual({ day: 3, of: 4 });
  expect(trainingDayPosition(days, "wed")).toBeNull();
});

it("picks the most trained lifts of the last 90 days", () => {
  const points = [point(1, "2026-10-01", 200), point(1, "2026-12-01", 218, 2), point(2, "2026-12-02", 300), point(3, "2026-01-01", 400)];
  const lifts = mainLifts(points, "2026-12-10");
  expect(lifts.map((lift) => lift.exerciseId)).toEqual([1, 2]);
  expect(lifts[0]).toMatchObject({ e1RM: 218, delta: 18, values: [200, 218] });
  expect(bestE1RM(points, 3)).toBe(400);
  expect(bestE1RM(points, 9)).toBeNull();
});

it("scales a sparkline into its box", () => {
  expect(sparkPath([1, 3], 10, 4)).toBe("M 0.0 4.0 L 10.0 0.0");
  expect(sparkPath([5], 10, 4)).toBe("");
});
