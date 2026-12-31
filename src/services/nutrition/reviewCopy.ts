import type { UnitSystem } from "@/types";
import { bodyWeightFromStorage } from "@/utils/bodyMeasurements";
import { formatCompactDate } from "@/utils/date";
import { formatNumber } from "./food";
import type { ReviewResult } from "./weeklyReview";

/**
 * Words for a review. Kept apart from the algorithm so the decision can be tested on its
 * own and the copy can change without touching it. The copy is educational and optional:
 * no diagnoses, no promised outcomes, and no claim that food or supplements caused a change.
 */
export type ReviewCopy = { headline: string; evidence: string; next: string | null; observations: string[] };

const liftWord = (count: number) => count === 1 ? "lift" : "lifts";
const countWord = (count: number) => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][count] ?? String(count);

export function formatWeight(lb: number, unit: UnitSystem, digits = 1) {
  return `${bodyWeightFromStorage(lb, unit).toFixed(digits)} ${unit}`;
}

function rangeText(review: ReviewResult, unit: UnitSystem) {
  const goal = review.goal;
  if (!goal || goal.weeklyRateMinLb === null || goal.weeklyRateMaxLb === null) return "";
  const format = (lb: number) => String(Number(Math.abs(bodyWeightFromStorage(lb, unit)).toFixed(2)));
  if (goal.mode === "gain") return `${format(goal.weeklyRateMinLb)}–${format(goal.weeklyRateMaxLb)} ${unit} gain range`;
  if (goal.mode === "lose") return `${format(goal.weeklyRateMaxLb)}–${format(goal.weeklyRateMinLb)} ${unit} loss range`;
  return `±${format(goal.weeklyRateMaxLb)} ${unit} range`;
}

export function strengthSentence(review: ReviewResult) {
  const { strength } = review;
  const count = strength.matched.length;
  if (strength.signal === "limited") return count ? `Limited strength data: ${countWord(count)} matched ${liftWord(count)}.` : "Limited strength data.";
  const percent = strength.medianChangePercent ?? 0;
  if (strength.signal === "steady") return `${capitalize(countWord(count))} matched ${liftWord(count)} held steady.`;
  if (strength.signal === "mixed") return `Matched lifts were mixed across ${countWord(count)} ${liftWord(count)}.`;
  return `Estimated strength ${strength.signal === "improving" ? "rose" : "fell"} ${Math.abs(percent).toFixed(1)}% across ${countWord(count)} matched ${liftWord(count)}.`;
}

function capitalize(text: string) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

export function reviewCopy(review: ReviewResult, unit: UnitSystem): ReviewCopy {
  const [w0, w1, w2] = review.weeks;
  const observations: string[] = [];
  if (w0.calories.completeDays) observations.push(`Calories averaged ${formatNumber(Math.round(w0.calories.mean!))} kcal on ${w0.calories.completeDays} of 7 complete days.`);
  if (w0.protein.completeDays) observations.push(`Protein averaged ${formatNumber(Math.round(w0.protein.mean!))} g on ${w0.protein.completeDays} of 7 complete days.`);
  if (review.weightChange.latest !== null) observations.push(`Weekly weight average ${formatWeight(w0.weight.mean!, unit)}, ${signed(review.weightChange.latest, unit)} from the week before.`);
  else if (w0.weight.mean !== null) observations.push(`Weekly weight average ${formatWeight(w0.weight.mean, unit)}.`);
  if (review.strength.matched.length) observations.push(strengthSentence(review));

  const action = review.action;
  switch (review.reason) {
    case "guidance_off":
      return { headline: "Your week in numbers", evidence: observations[0] ?? "Log food, water or weigh-ins to see your week here.", next: "Suggestions are off. Turn them on in Goals if you want them.", observations };
    case "track_only":
    case "no_goal":
      return { headline: "Your week in numbers", evidence: observations[0] ?? "Log food, water or weigh-ins to see your week here.", next: review.reason === "no_goal" ? "Set a goal to compare your week with a plan." : null, observations };
    case "newer_plan":
      return { headline: "Your plan changed after this week", evidence: "These numbers are from your previous plan, so there's nothing to change yet.", next: "Your next review compares weeks under the new plan.", observations };
    case "protein_below_goal":
      if (action.kind !== "protein_toward_goal") break;
      return { headline: "Aim for your protein goal first",
        evidence: [`You averaged ${formatNumber(Math.round(w0.protein.mean!))} g against ${formatNumber(action.targetG)} g on ${w0.protein.completeDays} complete days.`,
          `That's a ${formatNumber(action.gapG)} g daily gap.`, review.strength.matched.length ? strengthSentence(review) : null].filter(Boolean).join(" "),
        next: "Your protein goal stays the same.", observations };
    case "calorie_gap":
      if (action.kind !== "calorie_gap") break;
      return { headline: "Close the gap to your calorie goal",
        evidence: `Weight changed ${signed(review.weightChange.latest!, unit)}, below your ${rangeText(review, unit)}. You averaged ${formatNumber(Math.round(w0.calories.mean!))} of ${formatNumber(action.targetKcal)} kcal, a ${formatNumber(action.gapKcal)} kcal daily gap.`,
        next: "Your calorie goal stays the same.", observations };
    case "increase_calories":
      if (action.kind !== "increase_calories") break;
      return { headline: "Consider increasing calories",
        evidence: `Your weekly averages were ${[w2, w1, w0].map((week) => bodyWeightFromStorage(week.weight.mean!, unit).toFixed(1)).join(", ").replace(/, ([^,]*)$/, " and $1")} ${unit}. Both changes were below your ${rangeText(review, unit)}. You met your calorie goal and ${strengthSentence(review).replace(/^./, (letter) => letter.toLowerCase())}`,
        next: action.toKcal !== null ? `Review ${formatNumber(action.fromKcal)} → ${formatNumber(action.toKcal)} kcal` : "Review your calorie goal", observations };
    case "slow_gain_strength_up":
      if (review.strength.signal !== "improving") {
        return { headline: "Keep your target for now",
          evidence: `Weight changed ${signed(review.weightChange.latest!, unit)}, below your ${rangeText(review, unit)}. ${strengthSentence(review)}`,
          next: "Review again next week, when there's more to compare.", observations };
      }
      return { headline: "Keep your target for now",
        evidence: `Weight ${review.weightChange.latest! <= 0.05 && review.weightChange.latest! >= -0.05 ? "was flat" : `changed ${signed(review.weightChange.latest!, unit)}`}, but ${strengthSentence(review).replace(/^./, (letter) => letter.toLowerCase())}`.replace(/\.$/, "."),
        next: "Review again next week.", observations };
    case "keep_plan":
      return { headline: "Keep your current plan", evidence: `Weight changed ${signed(review.weightChange.latest!, unit)}, inside your ${rangeText(review, unit)}.${review.strength.matched.length ? ` ${strengthSentence(review)}` : ""}`, next: null, observations };
    case "fast_loss":
      return { headline: "Weight dropped faster than planned", evidence: `Weight changed ${signed(review.weightChange.latest!, unit)}, faster than your ${rangeText(review, unit)}.`, next: "Take a look at whether your plan still fits.", observations };
    case "plan_discrepancy":
      return { headline: "This week didn't match your plan", evidence: review.weightChange.latest !== null ? `Weight changed ${signed(review.weightChange.latest, unit)} against your ${rangeText(review, unit)}.` : "Your week and your plan point different ways.", next: "Take a look at whether your plan still fits.", observations };
    case "insufficient_data":
      return { ...missingCopy(review, unit), observations };
  }
  return { headline: "Your week in numbers", evidence: observations[0] ?? "", next: null, observations };
}

function signed(lb: number, unit: UnitSystem) {
  const value = bodyWeightFromStorage(lb, unit);
  return `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2).replace(/0$/, "")} ${unit}`;
}

/** What is missing, said exactly, with the next step. */
export function missingCopy(review: ReviewResult, _unit: UnitSystem): { headline: string; evidence: string; next: string | null } {
  if (review.skipped.includes("weight")) return { headline: "Your plan changed mid-week", evidence: "The weekly range changed during these two weeks, so they can't be compared fairly.", next: "Your next review uses full weeks under the new plan." };
  const first = review.missing[0];
  if (!first) return { headline: "Not enough to compare yet", evidence: "Keep logging and check back next week.", next: null };
  const week = first.weekStart === review.weekStart ? "last week" : first.weekStart ? `the week of ${formatCompactDate(first.weekStart)}` : "";
  if (first.metric === "range") return { headline: "Set a weekly range to compare", evidence: "Your plan has no weekly weight range yet.", next: "Add one in Goals." };
  if (first.metric === "weight") return { headline: "Not enough weigh-ins", evidence: `Only ${first.have} of the ${first.need} weigh-in days needed for ${week}.`, next: "Weigh in on a few more days to compare." };
  const metric = first.metric === "calories" ? "calorie" : "protein";
  const more = first.need - first.have;
  return { headline: `Only ${first.have} of 7 days complete`, evidence: `Only ${first.have} of 7 days have complete ${metric} logs.`, next: `Review ${countWord(more)} more ${more === 1 ? "day" : "days"} from ${week} to compare.` };
}
