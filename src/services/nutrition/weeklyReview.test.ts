import { describe, expect, it } from "vitest";

import { addCalendarDays } from "@/domain/calendar";
import { growthMetricVersion } from "@/services/strength/strengthService";
import type { ExerciseScorePoint } from "@/types";
import { bodyWeightToStorage } from "@/utils/bodyMeasurements";
import { reviewCopy } from "./reviewCopy";
import type { NutritionGoal, ReviewDecision } from "./types";
import { buildWeeklyReview, hasProposal, strengthEvidence, weekStartOf, type ReviewDayInput, type ReviewInput, type ReviewWeighIn } from "./weeklyReview";

// Wednesday. Latest complete week: Mon Dec 7 – Sun Dec 13; before it Nov 30 and Nov 23.
const reviewDate = "2026-12-16";
const W0 = "2026-12-07";
const W1 = "2026-11-30";
const W2 = "2026-11-23";
const kg = (value: number) => bodyWeightToStorage(value, "kg");

function goal(patch: Partial<NutritionGoal> = {}): NutritionGoal {
  return { id: "g1", effectiveDate: "2026-11-01", mode: "gain", calorieTarget: 2500, proteinTargetG: 160, waterTargetMl: null,
    weeklyRateMinLb: kg(0.2), weeklyRateMaxLb: kg(0.3), calorieStepKcal: 100, revision: 1, createdAt: "2026-11-01T00:00:00Z", ...patch };
}

function week(start: string, values: { kcal?: number | null; protein?: number | null; complete?: number; proteinComplete?: number }): ReviewDayInput[] {
  const complete = values.complete ?? 7;
  return Array.from({ length: 7 }, (_, index) => ({ date: addCalendarDays(start, index), kcal: values.kcal ?? null, proteinG: values.protein ?? null,
    caloriesComplete: index < complete && values.kcal != null, proteinComplete: index < (values.proteinComplete ?? complete) && values.protein != null }));
}

function weights(start: string, weightKg: number, dates = 3): ReviewWeighIn[] {
  return Array.from({ length: dates }, (_, index) => ({ date: addCalendarDays(start, index * 2), weightLb: kg(weightKg) }));
}

let sessionId = 1;
function lift(exerciseId: number, date: string, e1rm: number, comparisonKey = `exercise:${exerciseId}:load:external`): ExerciseScorePoint {
  return { exerciseId, sessionId: sessionId++, exerciseName: `Lift ${exerciseId}`, date, performancePoints: 1, estimated1RM: e1rm, failureVolume: 1, fatigueResistance: 1,
    normalizedStrength: 1, normalizedVolume: 1, normalizedResistance: 1, score: 1, volume: 1, topSet: e1rm, workingSets: [],
    metricVersion: growthMetricVersion, comparisonKey, comparability: "comparable", loadType: "external" };
}
/** Matched lifts in both latest weeks with the given percentage change each. */
function lifts(changes: number[]) {
  return changes.flatMap((change, index) => [lift(index + 1, addCalendarDays(W1, 1), 100), lift(index + 1, addCalendarDays(W0, 1), 100 * (1 + change / 100))]);
}

function input(patch: Partial<ReviewInput> = {}): ReviewInput {
  return {
    reviewDate, goals: [goal()], guidanceEnabled: true,
    days: [...week(W2, { kcal: 2500, protein: 165 }), ...week(W1, { kcal: 2500, protein: 165 }), ...week(W0, { kcal: 2510, protein: 165 })],
    weighIns: [...weights(W2, 80.0), ...weights(W1, 80.0), ...weights(W0, 80.1)],
    strengthPoints: lifts([0.5, -0.5, 1]), ...patch
  };
}

describe("weekly review windows", () => {
  it("reviews the last complete Monday–Sunday week and never the current one", () => {
    expect(weekStartOf("2026-12-16")).toBe("2026-12-14");
    expect(weekStartOf("2026-12-14")).toBe("2026-12-14");
    expect(weekStartOf("2026-12-20")).toBe("2026-12-14");
    const review = buildWeeklyReview(input({ days: [...input().days, ...week("2026-12-14", { kcal: 9000, protein: 1 })] }));
    expect(review.weekStart).toBe(W0);
    expect(review.weeks.map((item) => item.start)).toEqual([W0, W1, W2]);
    expect(review.weeks[0].calories.mean).toBe(2510);
    expect(review.nextEligibleReviewDate).toBe("2026-12-21");
  });

  it("is stable across the DST change in early November", () => {
    const review = buildWeeklyReview(input({ reviewDate: "2026-11-04", goals: [goal({ effectiveDate: "2026-10-01" })] }));
    expect(review.weeks[0]).toMatchObject({ start: "2026-10-26", end: "2026-11-01" });
  });
});

describe("example reviews", () => {
  it("protein first: 132 g against 160 g on 6 complete days, two matched lifts steady", () => {
    const review = buildWeeklyReview(input({
      days: [...week(W1, { kcal: 2500, protein: 140, complete: 6 }), ...week(W0, { kcal: 2500, protein: 132, complete: 6 })], strengthPoints: lifts([0.5, 1])
    }));
    expect(review.reason).toBe("protein_below_goal");
    expect(review.action).toMatchObject({ kind: "protein_toward_goal", targetG: 160, gapG: 28 });
    expect(reviewCopy(review, "kg")).toMatchObject({
      headline: "Aim for your protein goal first",
      evidence: "You averaged 132 g against 160 g on 6 complete days. That's a 28 g daily gap. Two matched lifts held steady."
    });
    expect(hasProposal(review)).toBe(true);
  });

  it("consider increasing calories: 80.0, 80.0 and 80.1 kg below a 0.2–0.3 kg range, calories met, three lifts steady", () => {
    const review = buildWeeklyReview(input());
    expect(review.reason).toBe("increase_calories");
    expect(review.action).toEqual({ kind: "increase_calories", fromKcal: 2500, toKcal: 2600, stepKcal: 100, effectiveDate: "2026-12-17" });
    const copy = reviewCopy(review, "kg");
    expect(copy.evidence).toBe("Your weekly averages were 80.0, 80.0 and 80.1 kg. Both changes were below your 0.2–0.3 kg gain range. You met your calorie goal and three matched lifts held steady.");
    expect(copy.next).toBe("Review 2,500 → 2,600 kcal");
  });

  it("without a configured step it proposes no invented amount", () => {
    const review = buildWeeklyReview(input({ goals: [goal({ calorieStepKcal: null })] }));
    expect(review.action).toMatchObject({ kind: "increase_calories", toKcal: null });
    expect(reviewCopy(review, "kg").next).toBe("Review your calorie goal");
  });

  it("keep your target: weight flat but estimated strength rose 3.2% across three matched lifts", () => {
    const review = buildWeeklyReview(input({ strengthPoints: lifts([3.2, 3.2, 3.2]) }));
    expect(review.reason).toBe("slow_gain_strength_up");
    expect(review.action.kind).toBe("review_next_week");
    expect(reviewCopy(review, "kg").headline).toBe("Keep your target for now");
    expect(reviewCopy(review, "kg").evidence).toBe("Weight changed +0.1 kg, but estimated strength rose 3.2% across three matched lifts.");
  });

  it("only 3 of 7 days complete: names the incomplete dates and how many more to review", () => {
    const review = buildWeeklyReview(input({ goals: [goal({ proteinTargetG: null })], days: [...week(W2, { kcal: 2500 }), ...week(W1, { kcal: 2500 }), ...week(W0, { kcal: 2000, complete: 3 })] }));
    expect(review.reason).toBe("insufficient_data");
    expect(review.missing[0]).toMatchObject({ metric: "calories", weekStart: W0, have: 3, need: 5 });
    expect(review.missing[0].dates).toHaveLength(4);
    expect(reviewCopy(review, "kg")).toMatchObject({ evidence: "Only 3 of 7 days have complete calorie logs.", next: "Review two more days from last week to compare." });
  });
});

describe("guards", () => {
  it("track only, guidance off or no goal show observations only", () => {
    expect(buildWeeklyReview(input({ guidanceEnabled: false })).reason).toBe("guidance_off");
    expect(buildWeeklyReview(input({ goals: [goal({ mode: "track" })] })).reason).toBe("track_only");
    expect(buildWeeklyReview(input({ goals: [] })).reason).toBe("no_goal");
    expect(buildWeeklyReview(input({ guidanceEnabled: false })).action.kind).toBe("none");
  });

  it("four complete food days are not enough; five are", () => {
    const four = buildWeeklyReview(input({ days: [...week(W1, { kcal: 2500, protein: 100, complete: 4 }), ...week(W0, { kcal: 2500, protein: 100, complete: 4 })] }));
    expect(four.reason).not.toBe("protein_below_goal");
    const five = buildWeeklyReview(input({ days: [...week(W1, { kcal: 2500, protein: 100, complete: 5 }), ...week(W0, { kcal: 2500, protein: 100, complete: 5 })] }));
    expect(five.reason).toBe("protein_below_goal");
  });

  it("protein exactly at 90% is not below the floor", () => {
    const review = buildWeeklyReview(input({ days: [...input().days.filter((day) => day.date < W1), ...week(W1, { kcal: 2500, protein: 144 }), ...week(W0, { kcal: 2510, protein: 144 })] }));
    expect(review.reason).not.toBe("protein_below_goal");
  });

  it("a single weigh-in leaves weight decisions unmade but still reports protein", () => {
    const review = buildWeeklyReview(input({ weighIns: [...weights(W1, 80), { date: W0, weightLb: kg(80.1) }] }));
    expect(review.reason).toBe("insufficient_data");
    expect(review.missing).toContainEqual(expect.objectContaining({ metric: "weight", weekStart: W0, have: 1, need: 3 }));
    const protein = buildWeeklyReview(input({ weighIns: [], days: [...week(W1, { kcal: 2500, protein: 100 }), ...week(W0, { kcal: 2500, protein: 100 })] }));
    expect(protein.reason).toBe("protein_below_goal");
  });

  it("tape-only days never count and weight is not forward-filled", () => {
    const review = buildWeeklyReview(input({ weighIns: [...weights(W2, 80), ...weights(W1, 80), ...weights(W0, 80.1, 2)] }));
    expect(review.weeks[0].weight).toMatchObject({ dates: 2, mean: null, sufficient: false });
  });

  it("a missing protein target never blocks a calorie-only user", () => {
    const review = buildWeeklyReview(input({ goals: [goal({ proteinTargetG: null })], days: [...week(W2, { kcal: 2500 }), ...week(W1, { kcal: 2500 }), ...week(W0, { kcal: 2510 })] }));
    expect(review.reason).toBe("increase_calories");
  });

  it("missing water never suppresses a food review", () => {
    expect(buildWeeklyReview(input({ goals: [goal({ waterTargetMl: 3000 })] })).reason).toBe("increase_calories");
  });

  it("calories below 95% of goal show the gap first and keep the goal", () => {
    const review = buildWeeklyReview(input({ days: [...input().days.filter((day) => day.date < W0), ...week(W0, { kcal: 2300, protein: 165 })] }));
    expect(review.reason).toBe("calorie_gap");
    expect(review.action).toEqual({ kind: "calorie_gap", targetKcal: 2500, gapKcal: 200 });
    const atFloor = buildWeeklyReview(input({ days: [...input().days.filter((day) => day.date < W0), ...week(W0, { kcal: 2375, protein: 165 })] }));
    expect(atFloor.reason).toBe("increase_calories");
  });

  it("a calorie target changed mid-window skips the calorie decisions", () => {
    const review = buildWeeklyReview(input({ goals: [goal(), goal({ id: "g2", effectiveDate: "2026-12-10", calorieTarget: 2600 })] }));
    expect(review.reason).not.toBe("increase_calories");
    expect(review.skipped).toContain("calories");
  });

  it("a newer plan than the review period shows historical observations only", () => {
    const review = buildWeeklyReview(input({ goals: [goal(), goal({ id: "g2", effectiveDate: "2026-12-15", calorieTarget: 2700 })] }));
    expect(review.reason).toBe("newer_plan");
    expect(review.action.kind).toBe("none");
  });

  it("weight inside the range keeps the plan; equality at a bound is in range", () => {
    const review = buildWeeklyReview(input({ weighIns: [...weights(W2, 80), ...weights(W1, 80), ...weights(W0, 80.2)] }));
    expect(review.reason).toBe("keep_plan");
    const exact = buildWeeklyReview(input({ weighIns: [...weights(W1, 80), { date: W0, weightLb: kg(80) + kg(0.2) }, { date: addCalendarDays(W0, 1), weightLb: kg(80) + kg(0.2) }, { date: addCalendarDays(W0, 2), weightLb: kg(80) + kg(0.2) }] }));
    expect(exact.reason).toBe("keep_plan");
  });

  it("kg and lb inputs give the same decision", () => {
    const lbGoal = goal({ weeklyRateMinLb: 0.2 * 2.2046226218, weeklyRateMaxLb: 0.3 * 2.2046226218 });
    expect(buildWeeklyReview(input({ goals: [lbGoal] })).reason).toBe(buildWeeklyReview(input()).reason);
  });

  it("unexpectedly fast loss invites a plan review without prescribing cuts", () => {
    const review = buildWeeklyReview(input({ goals: [goal({ mode: "lose", weeklyRateMinLb: -kg(0.5), weeklyRateMaxLb: -kg(0.25) })], weighIns: [...weights(W1, 80), ...weights(W0, 78.5)] }));
    expect(review.reason).toBe("fast_loss");
    expect(review.action.kind).toBe("review_plan");
    expect(JSON.stringify(reviewCopy(review, "kg"))).not.toMatch(/cut|eat less|exercise more|fat|muscle/i);
  });

  it("maintain within its band keeps the plan; a single bad workout does not matter", () => {
    const points = [...lifts([0.5, 0.5]), lift(1, addCalendarDays(W0, 3), 70)];
    const review = buildWeeklyReview(input({ goals: [goal({ mode: "maintain", weeklyRateMinLb: -kg(0.2), weeklyRateMaxLb: kg(0.2) })], strengthPoints: points }));
    expect(review.reason).toBe("keep_plan");
  });

  it("mixed strength (one up, one down, median flat) withholds a numeric increase", () => {
    const review = buildWeeklyReview(input({ strengthPoints: lifts([5, -5]) }));
    expect(review.strength.signal).toBe("mixed");
    expect(review.strength.medianChangePercent).toBeCloseTo(0, 6);
    expect(review.reason).toBe("slow_gain_strength_up");
  });
});

describe("strength evidence", () => {
  const latest = { start: W0, end: addCalendarDays(W0, 6) };
  const previous = { start: W1, end: addCalendarDays(W1, 6) };

  it("never merges different machine tags, tagged with untagged, or a new lift", () => {
    const points = [
      lift(1, addCalendarDays(W1, 1), 100, "exercise:1:machine:window"), lift(1, addCalendarDays(W0, 1), 130, "exercise:1:machine:door"),
      lift(1, addCalendarDays(W1, 2), 100, "exercise:1:machine:untagged"), lift(1, addCalendarDays(W0, 2), 101, "exercise:1:machine:untagged"),
      lift(9, addCalendarDays(W0, 2), 50)
    ];
    const evidence = strengthEvidence(points, latest, previous);
    expect(evidence.matched.map((item) => item.comparisonKey)).toEqual(["exercise:1:machine:untagged"]);
    expect(evidence.excluded.map((item) => item.reason).sort()).toEqual(["only_latest_week", "only_latest_week", "only_previous_week"]);
    expect(evidence.signal).toBe("limited");
  });

  it("uses medians per context per week and ignores ineligible points", () => {
    const points = [
      lift(1, addCalendarDays(W1, 0), 100), lift(1, addCalendarDays(W1, 2), 100), lift(1, addCalendarDays(W1, 4), 40),
      lift(1, addCalendarDays(W0, 0), 102), { ...lift(2, addCalendarDays(W0, 0), 500), comparability: "self_context" as const },
      { ...lift(3, addCalendarDays(W0, 0), 500), metricVersion: "old" }
    ];
    const evidence = strengthEvidence(points, latest, previous);
    expect(evidence.matched).toHaveLength(1);
    expect(evidence.matched[0].previousMedian).toBe(100);
    expect(evidence.matched[0].changePercent).toBeCloseTo(2, 6);
  });

  it("treats exactly ±2% as steady", () => {
    expect(strengthEvidence(lifts([2, -2]), latest, previous).signal).toBe("steady");
    expect(strengthEvidence(lifts([2.01, 2.01]), latest, previous).signal).toBe("improving");
  });
});

describe("decisions", () => {
  const decision = (patch: Partial<ReviewDecision>): ReviewDecision => ({ weekStart: W0, algorithmVersion: "nutrition-review.v1", goalId: "g1", goalRevision: 1,
    evidenceKey: buildWeeklyReview(input()).evidenceKey, action: "increase_calories", decision: "dismissed", decidedAt: "2026-12-16T10:00:00Z", ...patch });

  it("recognizes an existing decision on the same evidence and marks edited history stale", () => {
    expect(buildWeeklyReview(input({ decisions: [decision({})] })).decision?.decision).toBe("dismissed");
    const stale = buildWeeklyReview(input({ decisions: [decision({ evidenceKey: "old" })] }));
    expect(stale.decision).toBeNull();
    expect(stale.staleDecision).not.toBeNull();
    expect(hasProposal(stale)).toBe(true);
  });

  it("does not repeat a dismissed suggestion inside its evidence window", () => {
    const review = buildWeeklyReview(input({ decisions: [decision({ weekStart: W1, evidenceKey: "earlier" })] }));
    expect(review.suppressed).toBe(true);
    expect(hasProposal(review)).toBe(false);
  });

  it("after applying an increase, the next weeks mix plans so no increase stacks", () => {
    const goals = [goal(), goal({ id: "g2", effectiveDate: "2026-12-17", calorieTarget: 2600 })];
    const nextWeek = buildWeeklyReview(input({ reviewDate: "2026-12-23", goals, days: [...input().days, ...week("2026-12-14", { kcal: 2600, protein: 165 })], weighIns: [...input().weighIns, ...weights("2026-12-14", 80.1)] }));
    expect(nextWeek.reason).not.toBe("increase_calories");
  });
});
