import { isCalendarDate } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import type { UnitSystem } from "@/types";
import { bodyWeightFromStorage, bodyWeightToStorage } from "@/utils/bodyMeasurements";
import { parseAmount } from "./food";
import { toMillilitres } from "./water";
import type { NutritionGoal, NutritionGoalInput, NutritionGoalMode, WaterUnit } from "./types";

export const goalModeLabels: Record<NutritionGoalMode, string> = { track: "Track only", gain: "Gain", maintain: "Maintain", lose: "Lose" };

/** The plan in force on a date: the newest goal effective on or before it. */
export function goalOn(goals: NutritionGoal[], date: CalendarDate): NutritionGoal | null {
  let best: NutritionGoal | null = null;
  for (const goal of goals) {
    if (goal.effectiveDate > date) continue;
    if (!best || goal.effectiveDate > best.effectiveDate || (goal.effectiveDate === best.effectiveDate && goal.revision > best.revision)) best = goal;
  }
  return best;
}

export function sortGoals(goals: NutritionGoal[]) {
  return [...goals].sort((left, right) => left.effectiveDate.localeCompare(right.effectiveDate) || left.revision - right.revision);
}

export type GoalDraft = {
  mode: NutritionGoalMode;
  calories: string;
  protein: string;
  water: string;
  /** Magnitudes per week in the body-weight unit; the mode gives the sign. */
  rateLow: string;
  rateHigh: string;
  step: string;
};

export function emptyGoalDraft(goal: NutritionGoal | null, weightUnit: UnitSystem, waterUnit: WaterUnit): GoalDraft {
  const rate = (value: number | null) => value === null ? "" : trim(Math.abs(bodyWeightFromStorage(value, weightUnit)), 2);
  const water = goal?.waterTargetMl == null ? "" : trim(waterUnit === "l" ? goal.waterTargetMl / 1000 : waterUnit === "floz" ? goal.waterTargetMl / 29.5735295625 : goal.waterTargetMl, waterUnit === "ml" ? 0 : 1);
  const [low, high] = goal ? goal.mode === "lose" ? [goal.weeklyRateMaxLb, goal.weeklyRateMinLb] : [goal.weeklyRateMinLb, goal.weeklyRateMaxLb] : [null, null];
  return {
    mode: goal?.mode ?? "track",
    calories: goal?.calorieTarget == null ? "" : String(goal.calorieTarget),
    protein: goal?.proteinTargetG == null ? "" : String(goal.proteinTargetG),
    water,
    rateLow: goal?.mode === "maintain" ? rate(goal.weeklyRateMaxLb) : rate(low),
    rateHigh: goal?.mode === "maintain" ? "" : rate(high),
    step: goal?.calorieStepKcal == null ? "" : String(goal.calorieStepKcal)
  };
}

function trim(value: number, digits: number) {
  return String(Number(value.toFixed(digits)));
}

/**
 * Turns the editor into a goal. Gain ranges are positive, Lose ranges negative and Maintain a
 * symmetric band around zero, all stored as signed pounds per week without rounding.
 */
export function parseGoalDraft(draft: GoalDraft, effectiveDate: CalendarDate, weightUnit: UnitSystem, waterUnit: WaterUnit): { ok: true; value: NutritionGoalInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!isCalendarDate(effectiveDate)) errors.date = "Choose a real start date.";
  const positive = (field: string, raw: string, max: number, label: string) => {
    const value = parseAmount(raw);
    if (value === null) return null;
    if (!Number.isFinite(value) || value <= 0) { errors[field] = `Enter ${label} above zero, or leave it blank.`; return null; }
    if (value > max) { errors[field] = `Check ${label}: that's above ${max.toLocaleString()}.`; return null; }
    return value;
  };
  const calories = positive("calories", draft.calories, 15000, "the calorie target");
  const protein = positive("protein", draft.protein, 1000, "the protein target");
  const waterValue = positive("water", draft.water, waterUnit === "ml" ? 10000 : waterUnit === "l" ? 10 : 340, "the water target");
  const step = positive("step", draft.step, 1000, "the calorie step");
  const maxRate = weightUnit === "kg" ? 2 : 4.5;
  const low = positive("rateLow", draft.rateLow, maxRate, "the weekly change");
  const high = positive("rateHigh", draft.rateHigh, maxRate, "the weekly change");
  let min: number | null = null;
  let max: number | null = null;
  if (draft.mode === "gain" || draft.mode === "lose") {
    if ((low === null) !== (high === null) && !errors.rateLow && !errors.rateHigh) errors.rateHigh = "Enter both ends of the range, or neither.";
    else if (low !== null && high !== null) {
      if (low > high) errors.rateHigh = "The second number should be the larger one.";
      const lowLb = bodyWeightToStorage(low, weightUnit);
      const highLb = bodyWeightToStorage(high, weightUnit);
      [min, max] = draft.mode === "gain" ? [lowLb, highLb] : [-highLb, -lowLb];
    }
  } else if (draft.mode === "maintain" && low !== null) {
    const band = bodyWeightToStorage(low, weightUnit);
    [min, max] = [-band, band];
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: {
    effectiveDate, mode: draft.mode, calorieTarget: calories === null ? null : Math.round(calories), proteinTargetG: protein === null ? null : Math.round(protein * 10) / 10,
    waterTargetMl: waterValue === null ? null : toMillilitres(waterValue, waterUnit), weeklyRateMinLb: min, weeklyRateMaxLb: max,
    calorieStepKcal: step === null ? null : Math.round(step)
  } };
}

/** "Gain 0.2–0.3 kg a week". */
export function describeRate(goal: Pick<NutritionGoal, "mode" | "weeklyRateMinLb" | "weeklyRateMaxLb">, unit: UnitSystem) {
  if (goal.weeklyRateMinLb === null || goal.weeklyRateMaxLb === null) return null;
  const format = (lb: number) => trim(Math.abs(bodyWeightFromStorage(lb, unit)), 2);
  if (goal.mode === "maintain") return `Stay within ±${format(goal.weeklyRateMaxLb)} ${unit} a week`;
  if (goal.mode === "gain") return `Gain ${format(goal.weeklyRateMinLb)}–${format(goal.weeklyRateMaxLb)} ${unit} a week`;
  if (goal.mode === "lose") return `Lose ${format(goal.weeklyRateMaxLb)}–${format(goal.weeklyRateMinLb)} ${unit} a week`;
  return null;
}

/** Whether two goal rows describe the same targets (ignoring identity and start date). */
export function sameTargets(left: NutritionGoal | null, right: NutritionGoal | null) {
  if (!left || !right) return left === right;
  return left.mode === right.mode && left.calorieTarget === right.calorieTarget && left.proteinTargetG === right.proteinTargetG
    && left.weeklyRateMinLb === right.weeklyRateMinLb && left.weeklyRateMaxLb === right.weeklyRateMaxLb;
}
