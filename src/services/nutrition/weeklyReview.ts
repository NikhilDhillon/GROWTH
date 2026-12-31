import { addCalendarDays, calendarWeekday, isCalendarDate } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import { growthMetricVersion } from "@/services/strength/strengthService";
import type { ExerciseScorePoint } from "@/types";
import { goalOn } from "./goals";
import type { NutritionGoal, ReviewDecision } from "./types";

/**
 * The weekly nutrition review, v1. A pure function of its inputs: the review date, the goal
 * history, confirmed day totals, weigh-ins and eligible strength points. It returns structured
 * evidence, one reason code and at most one proposed action; wording lives in reviewCopy.ts.
 *
 * These thresholds are product heuristics chosen to decide when a suggestion is worth showing.
 * They are configurable and tested, and make no claim of clinical validation.
 *
 * Boundaries (all comparisons use unrounded storage values: kcal, grams, pounds):
 * - A week has enough food data for a metric at `minCompleteDays` or more confirmed days (>=).
 * - A week has a weight mean at `minWeighInDates` or more distinct weigh-in dates (>=).
 * - Protein is below goal when the weekly mean is strictly below `proteinFloor` x target (<).
 * - Calories are below goal when the weekly mean is strictly below `calorieFloor` x target (<).
 * - Calories meet the goal when |mean - target| <= `calorieTolerance` x target (inclusive).
 * - Weight change is behind plan when strictly below the range's lower bound (<); a change equal
 *   to either bound is in range. Bounds allow 1e-6 lb of floating-point noise, so a value entered
 *   in kg that lands exactly on the bound is not misread as just outside it.
 * - A matched lift is steady from -`steadyPercent`% through +`steadyPercent`% inclusive.
 */
export const reviewAlgorithmVersion = "nutrition-review.v1";

export type ReviewConfig = {
  minCompleteDays: number;
  minWeighInDates: number;
  proteinFloor: number;
  calorieFloor: number;
  calorieTolerance: number;
  steadyPercent: number;
  minStrengthExercises: number;
};

const boundaryEpsilonLb = 1e-6;

export const defaultReviewConfig: ReviewConfig = {
  minCompleteDays: 5, minWeighInDates: 3, proteinFloor: 0.9, calorieFloor: 0.95, calorieTolerance: 0.05, steadyPercent: 2, minStrengthExercises: 2
};

export type ReviewDayInput = { date: CalendarDate; kcal: number | null; proteinG: number | null; caloriesComplete: boolean; proteinComplete: boolean };
export type ReviewWeighIn = { date: CalendarDate; weightLb: number };

export type ReviewInput = {
  reviewDate: CalendarDate;
  goals: NutritionGoal[];
  guidanceEnabled: boolean;
  days: ReviewDayInput[];
  weighIns: ReviewWeighIn[];
  strengthPoints: ExerciseScorePoint[];
  decisions?: ReviewDecision[];
  config?: Partial<ReviewConfig>;
};

export type MetricWeek = { completeDays: number; mean: number | null; sufficient: boolean; incompleteDates: CalendarDate[] };
export type WeekEvidence = {
  start: CalendarDate;
  end: CalendarDate;
  calories: MetricWeek;
  protein: MetricWeek;
  weight: { dates: number; mean: number | null; sufficient: boolean };
};

export type MatchedLift = { comparisonKey: string; exerciseId: number; exerciseName: string; previousMedian: number; latestMedian: number; changePercent: number };
export type StrengthSignal = "improving" | "steady" | "declining" | "mixed" | "limited";
export type StrengthEvidence = {
  matched: MatchedLift[];
  excluded: Array<{ exerciseName: string; comparisonKey: string; reason: "only_latest_week" | "only_previous_week" }>;
  distinctExercises: number;
  medianChangePercent: number | null;
  signal: StrengthSignal;
};

export type ReviewReason =
  | "guidance_off"
  | "track_only"
  | "no_goal"
  | "newer_plan"
  | "protein_below_goal"
  | "calorie_gap"
  | "increase_calories"
  | "slow_gain_strength_up"
  | "keep_plan"
  | "plan_discrepancy"
  | "fast_loss"
  | "insufficient_data";

export type ReviewAction =
  | { kind: "none" }
  | { kind: "protein_toward_goal"; targetG: number; gapG: number }
  | { kind: "calorie_gap"; targetKcal: number; gapKcal: number }
  | { kind: "increase_calories"; fromKcal: number; toKcal: number | null; stepKcal: number | null; effectiveDate: CalendarDate }
  | { kind: "review_next_week" }
  | { kind: "keep_plan" }
  | { kind: "review_plan" };

export type MissingEvidence = { metric: "calories" | "protein" | "weight" | "goal" | "range"; weekStart: CalendarDate | null; have: number; need: number; dates: CalendarDate[] };

export type ReviewResult = {
  algorithmVersion: string;
  reviewDate: CalendarDate;
  /** Monday of the latest complete week; one review per account and week. */
  weekStart: CalendarDate;
  /** Latest complete week first. */
  weeks: [WeekEvidence, WeekEvidence, WeekEvidence];
  /** Signed pounds: latest week minus the week before, and that week minus the one before it. */
  weightChange: { latest: number | null; previous: number | null };
  strength: StrengthEvidence;
  goal: NutritionGoal | null;
  currentGoal: NutritionGoal | null;
  reason: ReviewReason;
  action: ReviewAction;
  missing: MissingEvidence[];
  /** Decisions skipped because a relevant goal changed inside their window. */
  skipped: Array<"protein" | "calories" | "weight">;
  evidenceKey: string;
  nextEligibleReviewDate: CalendarDate;
  /** A decision already made on this exact evidence. */
  decision: ReviewDecision | null;
  /** A decision was made for this week, but the evidence has since changed. */
  staleDecision: ReviewDecision | null;
  /** Suggestions were withheld because the same one was dismissed within its window. */
  suppressed: boolean;
};

/** Monday on or before the date. */
export function weekStartOf(date: CalendarDate): CalendarDate {
  const order = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  return addCalendarDays(date, -order.indexOf(calendarWeekday(date)));
}

export function weekDates(start: CalendarDate) {
  return Array.from({ length: 7 }, (_, index) => addCalendarDays(start, index));
}

function mean(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function metricWeek(days: Map<CalendarDate, ReviewDayInput>, dates: CalendarDate[], metric: "calories" | "protein", config: ReviewConfig): MetricWeek {
  const values: number[] = [];
  const incompleteDates: CalendarDate[] = [];
  for (const date of dates) {
    const day = days.get(date);
    const value = metric === "calories" ? day?.kcal : day?.proteinG;
    const complete = metric === "calories" ? day?.caloriesComplete : day?.proteinComplete;
    // Only confirmed days count; a missing day is never treated as zero.
    if (day && complete && value !== null && value !== undefined && Number.isFinite(value)) values.push(value);
    else incompleteDates.push(date);
  }
  return { completeDays: values.length, mean: mean(values), sufficient: values.length >= config.minCompleteDays, incompleteDates };
}

function weightWeek(weighIns: ReviewWeighIn[], dates: CalendarDate[], config: ReviewConfig) {
  const byDate = new Map<CalendarDate, number[]>();
  for (const weighIn of weighIns) {
    if (!dates.includes(weighIn.date) || !Number.isFinite(weighIn.weightLb) || weighIn.weightLb <= 0) continue;
    byDate.set(weighIn.date, [...(byDate.get(weighIn.date) ?? []), weighIn.weightLb]);
  }
  const perDate = [...byDate.values()].map((values) => mean(values)!);
  return { dates: perDate.length, mean: perDate.length >= config.minWeighInDates ? mean(perDate) : null, sufficient: perDate.length >= config.minWeighInDates };
}

/**
 * Matched strength across the two latest complete weeks. Only eligible, comparable points of
 * the current metric version count; contexts match on comparisonKey (exercise, load type and
 * machine tag), so different machines, tagged and untagged sets, and unrelated lifts never merge.
 */
export function strengthEvidence(points: ExerciseScorePoint[], latest: { start: CalendarDate; end: CalendarDate }, previous: { start: CalendarDate; end: CalendarDate }, config: ReviewConfig = defaultReviewConfig): StrengthEvidence {
  type Context = { exerciseId: number; exerciseName: string; latest: number[]; previous: number[] };
  const contexts = new Map<string, Context>();
  for (const point of points) {
    if (point.metricVersion !== growthMetricVersion || point.comparability !== "comparable" || !point.comparisonKey || !point.loadType) continue;
    if (!isCalendarDate(point.date) || !Number.isFinite(point.estimated1RM) || point.estimated1RM <= 0) continue;
    const inLatest = point.date >= latest.start && point.date <= latest.end;
    const inPrevious = point.date >= previous.start && point.date <= previous.end;
    if (!inLatest && !inPrevious) continue;
    const key = `${point.metricVersion}|${point.loadType}|${point.comparisonKey}`;
    const context = contexts.get(key) ?? { exerciseId: point.exerciseId, exerciseName: point.exerciseName, latest: [], previous: [] };
    (inLatest ? context.latest : context.previous).push(point.estimated1RM);
    contexts.set(key, context);
  }
  const matched: MatchedLift[] = [];
  const excluded: StrengthEvidence["excluded"] = [];
  for (const [key, context] of contexts) {
    const comparisonKey = key.split("|").slice(2).join("|");
    const latestMedian = median(context.latest);
    const previousMedian = median(context.previous);
    if (latestMedian === null || previousMedian === null) {
      excluded.push({ exerciseName: context.exerciseName, comparisonKey, reason: latestMedian === null ? "only_previous_week" : "only_latest_week" });
      continue;
    }
    matched.push({ comparisonKey, exerciseId: context.exerciseId, exerciseName: context.exerciseName, previousMedian, latestMedian, changePercent: ((latestMedian - previousMedian) / previousMedian) * 100 });
  }
  matched.sort((left, right) => left.exerciseName.localeCompare(right.exerciseName) || left.comparisonKey.localeCompare(right.comparisonKey));
  const distinctExercises = new Set(matched.map((lift) => lift.exerciseId)).size;
  const medianChangePercent = median(matched.map((lift) => lift.changePercent));
  let signal: StrengthSignal = "limited";
  if (distinctExercises >= config.minStrengthExercises && medianChangePercent !== null) {
    const rising = matched.some((lift) => lift.changePercent > config.steadyPercent);
    const falling = matched.some((lift) => lift.changePercent < -config.steadyPercent);
    signal = rising && falling ? "mixed" : medianChangePercent > config.steadyPercent ? "improving" : medianChangePercent < -config.steadyPercent ? "declining" : "steady";
  }
  return { matched, excluded, distinctExercises, medianChangePercent, signal };
}

/** The single value a goal field had across every day of a window, or "changed". */
function constantOver<T>(goals: NutritionGoal[], start: CalendarDate, end: CalendarDate, field: (goal: NutritionGoal | null) => T): T | "changed" {
  let value: T | undefined;
  for (let date = start; date <= end; date = addCalendarDays(date, 1)) {
    const next = field(goalOn(goals, date));
    if (value === undefined) value = next;
    else if (JSON.stringify(value) !== JSON.stringify(next)) return "changed";
  }
  return value as T;
}

function hashText(text: string) {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
  return (hash >>> 0).toString(36);
}

export function buildWeeklyReview(input: ReviewInput): ReviewResult {
  const config = { ...defaultReviewConfig, ...input.config };
  if (!isCalendarDate(input.reviewDate)) throw new Error("A weekly review needs a real calendar date.");
  const thisWeek = weekStartOf(input.reviewDate);
  // The current partial week is never reviewed.
  const starts = [addCalendarDays(thisWeek, -7), addCalendarDays(thisWeek, -14), addCalendarDays(thisWeek, -21)] as const;
  const days = new Map(input.days.filter((day) => isCalendarDate(day.date)).map((day) => [day.date, day]));
  const weeks = starts.map((start) => {
    const dates = weekDates(start);
    return { start, end: dates[6], calories: metricWeek(days, dates, "calories", config), protein: metricWeek(days, dates, "protein", config), weight: weightWeek(input.weighIns, dates, config) };
  }) as [WeekEvidence, WeekEvidence, WeekEvidence];
  const [w0, w1, w2] = weeks;
  const weightChange = {
    latest: w0.weight.mean !== null && w1.weight.mean !== null ? w0.weight.mean - w1.weight.mean : null,
    previous: w1.weight.mean !== null && w2.weight.mean !== null ? w1.weight.mean - w2.weight.mean : null
  };
  const strength = strengthEvidence(input.strengthPoints, w0, w1, config);
  const goal = goalOn(input.goals, w0.end);
  const currentGoal = goalOn(input.goals, input.reviewDate);
  const missing: MissingEvidence[] = [];
  const skipped: ReviewResult["skipped"] = [];
  const needFood = (metric: "calories" | "protein", week: WeekEvidence) => {
    if (!week[metric].sufficient) missing.push({ metric, weekStart: week.start, have: week[metric].completeDays, need: config.minCompleteDays, dates: week[metric].incompleteDates });
    return week[metric].sufficient;
  };
  const needWeight = (week: WeekEvidence) => {
    if (!week.weight.sufficient) missing.push({ metric: "weight", weekStart: week.start, have: week.weight.dates, need: config.minWeighInDates, dates: [] });
    return week.weight.sufficient;
  };

  let reason: ReviewReason = "insufficient_data";
  let action: ReviewAction = { kind: "none" };
  const decide = (nextReason: ReviewReason, nextAction: ReviewAction) => { reason = nextReason; action = nextAction; };

  const evaluate = () => {
    if (!input.guidanceEnabled) return decide("guidance_off", { kind: "none" });
    if (!goal) return decide("no_goal", { kind: "none" });
    // A plan newer than the review period: show what happened, not advice for an old plan.
    if (currentGoal && currentGoal.id !== goal.id && currentGoal.effectiveDate > w0.end) return decide("newer_plan", { kind: "none" });
    if (goal.mode === "track") return decide("track_only", { kind: "none" });

    // 1. Protein toward the user's own goal, independent of weight coverage.
    const proteinTarget = constantOver(input.goals, w1.start, w0.end, (item) => item?.proteinTargetG ?? null);
    if (proteinTarget === "changed") skipped.push("protein");
    else if (proteinTarget !== null) {
      const enough = [needFood("protein", w0), needFood("protein", w1)].every(Boolean);
      if (enough && w0.protein.mean! < config.proteinFloor * proteinTarget && w1.protein.mean! < config.proteinFloor * proteinTarget) {
        return decide("protein_below_goal", { kind: "protein_toward_goal", targetG: proteinTarget, gapG: proteinTarget - w0.protein.mean! });
      }
    }

    // 2. Weight against the plan's weekly range.
    const plan = constantOver(input.goals, w1.start, w0.end, (item) => item ? [item.mode, item.weeklyRateMinLb, item.weeklyRateMaxLb] as const : null);
    if (plan === "changed") { skipped.push("weight"); return decide("insufficient_data", { kind: "none" }); }
    const [mode, min, max] = plan ?? [goal.mode, null, null];
    if (min === null || max === null) {
      missing.push({ metric: "range", weekStart: null, have: 0, need: 1, dates: [] });
      return decide("insufficient_data", { kind: "none" });
    }
    if (![needWeight(w0), needWeight(w1)].every(Boolean)) return decide("insufficient_data", { kind: "none" });
    const latest = weightChange.latest!;
    const below = latest < min - boundaryEpsilonLb;
    const inRange = !below && latest <= max + boundaryEpsilonLb;
    if (inRange) return decide("keep_plan", { kind: "keep_plan" });

    if (mode === "gain" && below) {
      const calorieTarget = constantOver(input.goals, w0.start, w0.end, (item) => item?.calorieTarget ?? null);
      if (calorieTarget === "changed") skipped.push("calories");
      else if (calorieTarget !== null) {
        if (!needFood("calories", w0)) return decide("insufficient_data", { kind: "none" });
        // 3a. Eating below the existing goal: close that gap first, goal unchanged.
        if (w0.calories.mean! < config.calorieFloor * calorieTarget) return decide("calorie_gap", { kind: "calorie_gap", targetKcal: calorieTarget, gapKcal: calorieTarget - w0.calories.mean! });
      }
      // 3b. Behind twice, on plan for three weeks, protein met, lifts flat or declining.
      const samePlan = constantOver(input.goals, w2.start, w0.end, (item) => item ? [item.mode, item.calorieTarget, item.weeklyRateMinLb, item.weeklyRateMaxLb, item.proteinTargetG] as const : null);
      const previous = weightChange.previous;
      if (samePlan !== "changed" && calorieTarget !== "changed" && calorieTarget !== null && previous !== null && previous < min - boundaryEpsilonLb) {
        const caloriesOnGoal = [w0, w1, w2].every((week) => week.calories.sufficient && Math.abs(week.calories.mean! - calorieTarget) <= config.calorieTolerance * calorieTarget);
        const proteinTargetNow = proteinTarget === "changed" ? null : proteinTarget;
        const proteinMet = proteinTargetNow === null || [w0, w1].every((week) => week.protein.sufficient && week.protein.mean! >= config.proteinFloor * proteinTargetNow);
        if (caloriesOnGoal && proteinMet && (strength.signal === "steady" || strength.signal === "declining")) {
          const step = goal.calorieStepKcal;
          return decide("increase_calories", { kind: "increase_calories", fromKcal: calorieTarget, toKcal: step ? calorieTarget + step : null, stepKcal: step, effectiveDate: addCalendarDays(input.reviewDate, 1) });
        }
        if (!caloriesOnGoal) [w1, w2].forEach((week) => { if (!week.calories.sufficient) needFood("calories", week); });
      } else if (samePlan === "changed") skipped.push("calories");
      // 3c. Slow gain while matched lifts improve, mix or are too sparse: observe another week.
      if (strength.signal === "improving" || strength.signal === "mixed" || strength.signal === "limited") return decide("slow_gain_strength_up", { kind: "review_next_week" });
      return decide("plan_discrepancy", { kind: "review_plan" });
    }
    if (mode === "lose" && below) return decide("fast_loss", { kind: "review_plan" });
    return decide("plan_discrepancy", { kind: "review_plan" });
  };
  evaluate();

  const round = (value: number | null, digits = 2) => value === null ? null : Number(value.toFixed(digits));
  const evidenceKey = hashText(JSON.stringify({
    v: reviewAlgorithmVersion, goal: goal ? [goal.id, goal.revision] : null, current: currentGoal ? [currentGoal.id, currentGoal.revision] : null,
    weeks: weeks.map((week) => [week.calories.completeDays, round(week.calories.mean), week.protein.completeDays, round(week.protein.mean), week.weight.dates, round(week.weight.mean, 3)]),
    strength: strength.matched.map((lift) => [lift.comparisonKey, round(lift.changePercent)]), reason, action
  }));

  const weekStart = w0.start;
  const decisions = input.decisions ?? [];
  const forWeek = decisions.filter((decision) => decision.weekStart === weekStart).sort((left, right) => right.decidedAt.localeCompare(left.decidedAt))[0] ?? null;
  const decision = forWeek && (forWeek.evidenceKey === evidenceKey || forWeek.decision === "applied") ? forWeek : null;
  const staleDecision = forWeek && !decision ? forWeek : null;

  // A suggestion dismissed or kept under the same plan is not repeated until fresh weeks qualify.
  const windowStart = (action as ReviewAction).kind === "increase_calories" ? w2.start : w1.start;
  const suppressed = !decision && ["protein_toward_goal", "calorie_gap", "increase_calories"].includes((action as ReviewAction).kind) && decisions.some((earlier) =>
    earlier.weekStart < weekStart && earlier.weekStart >= windowStart && earlier.goalId === goal?.id && earlier.action === (action as ReviewAction).kind && earlier.decision !== "applied");

  return {
    algorithmVersion: reviewAlgorithmVersion, reviewDate: input.reviewDate, weekStart, weeks, weightChange, strength, goal, currentGoal,
    reason, action, missing: dedupeMissing(missing), skipped: [...new Set(skipped)], evidenceKey, nextEligibleReviewDate: addCalendarDays(thisWeek, 7),
    decision, staleDecision, suppressed
  };
}

function dedupeMissing(items: MissingEvidence[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.metric}:${item.weekStart}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Whether the review proposes something the user can accept, keep or dismiss. */
export function hasProposal(review: ReviewResult) {
  return !review.suppressed && !review.decision && ["protein_toward_goal", "calorie_gap", "increase_calories"].includes(review.action.kind);
}
