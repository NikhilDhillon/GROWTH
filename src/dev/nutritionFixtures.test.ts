import { describe, expect, it } from "vitest";

import { buildNutritionFixture, fixtureWeighIns } from "@/dev/nutritionFixtures";
import { summarizeDay } from "@/services/nutrition/food";
import { reviewCopy } from "@/services/nutrition/reviewCopy";
import { buildWeeklyReview } from "@/services/nutrition/weeklyReview";

const today = "2026-12-19";

function review(scenario: "realistic" | "sparse" | "conflicting", weeklyGainLb: number) {
  const doc = buildNutritionFixture(scenario, today);
  const dates = [...new Set(doc.entries.map((entry) => entry.date))];
  const days = dates.map((date) => summarizeDay(date, doc.entries.filter((entry) => entry.date === date), doc.completions.find((item) => item.date === date) ?? null, [], []));
  return buildWeeklyReview({ reviewDate: today, goals: doc.goals, guidanceEnabled: doc.preferences.guidanceEnabled, days, weighIns: fixtureWeighIns(today, weeklyGainLb), strengthPoints: [] });
}

describe("development nutrition fixtures", () => {
  it("are deterministic and stay in the past", () => {
    const first = buildNutritionFixture("realistic", today);
    expect(JSON.stringify(buildNutritionFixture("realistic", today))).toBe(JSON.stringify(first));
    expect(first.entries.every((entry) => entry.date < today)).toBe(true);
    expect(new Set(first.entries.map((entry) => entry.id)).size).toBe(first.entries.length);
    expect(first.entries.every((entry) => (entry.kcal ?? 0) > 0 && (entry.proteinG ?? 0) > 0)).toBe(true);
  });

  it("realistic weeks: slow gain keeps the target, gain in range keeps the plan", () => {
    const slow = review("realistic", 0.2);
    expect(slow.reason).toBe("slow_gain_strength_up");
    expect(reviewCopy(slow, "kg").headline).toBe("Keep your target for now");
    expect(review("realistic", 0.55).reason).toBe("keep_plan");
  });

  it("sparse weeks name exactly what is missing", () => {
    const sparse = review("sparse", 0.2);
    expect(sparse.reason).toBe("insufficient_data");
    expect(sparse.missing[0]).toMatchObject({ have: 3, need: 5 });
    expect(reviewCopy(sparse, "kg").next).toBe("Review two more days from last week to compare.");
  });

  it("a plan changed mid-week skips the affected decisions", () => {
    const conflicting = review("conflicting", 0.55);
    expect(conflicting.skipped).toEqual(expect.arrayContaining(["weight"]));
    expect(conflicting.action.kind).toBe("none");
  });
});
