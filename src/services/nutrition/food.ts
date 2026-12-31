import { isCalendarDate } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import type { DayCompletion, Drink, FoodEntry, NutritionDaySummary, SupplementEvent } from "./types";

/** Typo guards, not nutrition advice: a single entry above these is almost certainly a slip. */
export const foodLimits = { kcal: 20000, proteinG: 2000, nameLength: 80 } as const;

export type FoodField = "kcal" | "proteinG";
export type FoodValues = { name: string | null; kcal: number | null; proteinG: number | null };
export type FoodInputResult = { ok: true; value: FoodValues } | { ok: false; errors: Partial<Record<FoodField | "form" | "date", string>> };

/**
 * Reads a typed number. Blank is unknown (null). A comma is a decimal separator ("12,5"),
 * except a comma followed by exactly three digits, which groups thousands ("1,840").
 * Returns NaN for anything else so the caller can name the field.
 */
export function parseAmount(raw: string): number | null {
  const text = raw.trim().replace(/\s+/g, "");
  if (!text) return null;
  let normalized = text;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) normalized = text.replace(/,/g, "");
  else if (/^-?\d*,\d+$/.test(text) || /^-?\d+,$/.test(text)) normalized = text.replace(",", ".");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

/** Validates the Add food sheet. Calories alone, protein alone or both; never an all-zero entry. */
export function parseFoodInput(input: { name?: string; kcal: string; proteinG: string; date?: string }): FoodInputResult {
  const errors: Partial<Record<FoodField | "form" | "date", string>> = {};
  const kcal = parseAmount(input.kcal);
  const proteinG = parseAmount(input.proteinG);
  const check = (field: FoodField, value: number | null, max: number, label: string) => {
    if (value === null) return;
    if (!Number.isFinite(value)) errors[field] = `Enter ${label} as a number.`;
    else if (value < 0) errors[field] = `${label[0].toUpperCase()}${label.slice(1)} can't be negative.`;
    else if (value > max) errors[field] = `That's more than ${max.toLocaleString()} for one entry. Check the number.`;
  };
  check("kcal", kcal, foodLimits.kcal, "calories");
  check("proteinG", proteinG, foodLimits.proteinG, "protein");
  if (input.date !== undefined && !isCalendarDate(input.date)) errors.date = "Choose a real calendar date.";
  if (!errors.kcal && !errors.proteinG) {
    if (kcal === null && proteinG === null) errors.form = "Enter calories, protein or both.";
    else if ((kcal ?? 0) === 0 && (proteinG ?? 0) === 0) errors.form = "Both amounts are zero. Enter a positive amount for at least one.";
  }
  const name = (input.name ?? "").trim().replace(/\s+/g, " ").slice(0, foodLimits.nameLength) || null;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, kcal: roundTo(kcal, 1), proteinG: roundTo(proteinG, 1) } };
}

function roundTo(value: number | null, digits: number) {
  if (value === null) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export type FoodTotals = {
  entryCount: number;
  kcal: number | null;
  proteinG: number | null;
  /** Entries whose amount for that metric is unknown. */
  kcalUnknown: number;
  proteinUnknown: number;
};

export function foodTotals(entries: Array<Pick<FoodEntry, "kcal" | "proteinG">>): FoodTotals {
  let kcal: number | null = null;
  let proteinG: number | null = null;
  let kcalUnknown = 0;
  let proteinUnknown = 0;
  for (const entry of entries) {
    if (entry.kcal === null) kcalUnknown += 1; else kcal = (kcal ?? 0) + entry.kcal;
    if (entry.proteinG === null) proteinUnknown += 1; else proteinG = (proteinG ?? 0) + entry.proteinG;
  }
  return { entryCount: entries.length, kcal: kcal === null ? null : roundTo(kcal, 1), proteinG: proteinG === null ? null : roundTo(proteinG, 1), kcalUnknown, proteinUnknown };
}

/**
 * Whether a metric can be confirmed complete: at least one entry and a known value on
 * every entry. Returns the entries that still miss the value, so the screen can name them.
 */
export function completionEligibility(entries: FoodEntry[], field: FoodField) {
  const missing = entries.filter((entry) => entry[field] === null);
  return { eligible: entries.length > 0 && missing.length === 0, missing };
}

/**
 * Which completion flags an edit reopens. Adding or removing an entry changes the set the
 * confirmation covered, so both reopen; editing reopens only the metrics whose value changed.
 */
export function reopenedMetrics(previous: Pick<FoodEntry, "kcal" | "proteinG"> | null, next: Pick<FoodEntry, "kcal" | "proteinG"> | null) {
  if (!previous || !next) return { calories: true, protein: true };
  return { calories: previous.kcal !== next.kcal, protein: previous.proteinG !== next.proteinG };
}

/** Applies reopened metrics to a completion, never setting a flag. */
export function invalidateCompletion(completion: DayCompletion | null, reopened: { calories: boolean; protein: boolean }): DayCompletion | null {
  if (!completion) return null;
  const caloriesComplete = completion.caloriesComplete && !reopened.calories;
  const proteinComplete = completion.proteinComplete && !reopened.protein;
  if (caloriesComplete === completion.caloriesComplete && proteinComplete === completion.proteinComplete) return completion;
  return { ...completion, caloriesComplete, proteinComplete, revision: completion.revision + 1 };
}

/** A completion is trusted only while it still matches its entries. */
export function effectiveCompletion(entries: FoodEntry[], completion: DayCompletion | null) {
  return {
    caloriesComplete: Boolean(completion?.caloriesComplete) && completionEligibility(entries, "kcal").eligible,
    proteinComplete: Boolean(completion?.proteinComplete) && completionEligibility(entries, "proteinG").eligible
  };
}

export function summarizeDay(date: CalendarDate, entries: FoodEntry[], completion: DayCompletion | null, drinks: Drink[], supplementEvents: SupplementEvent[]): NutritionDaySummary {
  const totals = foodTotals(entries);
  const complete = effectiveCompletion(entries, completion);
  return {
    date, entryCount: totals.entryCount, kcal: totals.kcal, proteinG: totals.proteinG,
    kcalUnknownCount: totals.kcalUnknown, proteinUnknownCount: totals.proteinUnknown,
    caloriesComplete: complete.caloriesComplete, proteinComplete: complete.proteinComplete,
    waterMl: drinks.reduce((sum, drink) => sum + drink.volumeMl, 0), drinkCount: drinks.length, supplementEvents
  };
}

/**
 * Recent foods to log again: newest first, one per distinct name and amounts. Each is a
 * template; logging it creates a new, independent entry.
 */
export function recentFoods(entries: FoodEntry[], limit = 6) {
  const seen = new Set<string>();
  const result: Array<Pick<FoodEntry, "name" | "kcal" | "proteinG">> = [];
  for (const entry of [...entries].sort((left, right) => right.createdAt.localeCompare(left.createdAt))) {
    const key = JSON.stringify([entry.name?.toLowerCase() ?? null, entry.kcal, entry.proteinG]);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ name: entry.name, kcal: entry.kcal, proteinG: entry.proteinG });
    if (result.length >= limit) break;
  }
  return result;
}

/** "640 kcal · 42 g", with a dash for an unknown amount. */
export function formatFoodAmounts(entry: Pick<FoodEntry, "kcal" | "proteinG">) {
  return [entry.kcal === null ? "— kcal" : `${formatNumber(entry.kcal)} kcal`, entry.proteinG === null ? "— g" : `${formatNumber(entry.proteinG)} g`].join("  ·  ");
}

export function formatNumber(value: number, digits = 0) {
  const rounded = digits === 0 && Math.abs(value - Math.round(value)) < 0.05 ? Math.round(value) : value;
  return rounded.toLocaleString(undefined, { maximumFractionDigits: Number.isInteger(rounded) ? 0 : Math.max(digits, 1) });
}

/**
 * "660 left", "80 kcal over", or the amount alone without a goal. Overages read neutrally.
 */
export function remainingLabel(total: number | null, target: number | null, unit: string) {
  // With nothing logged there's no total to compare, so no "left" figure either.
  if (total === null || target === null || target <= 0) return null;
  const difference = target - total;
  if (Math.abs(difference) < 0.5) return "At goal";
  return difference > 0 ? `${formatNumber(difference)} ${unit} left` : `${formatNumber(-difference)} ${unit} over`;
}

/** Progress for a bar, capped at 100%; the label carries any overage. */
export function barFraction(total: number | null, target: number | null) {
  if (target === null || target <= 0 || total === null) return 0;
  return Math.min(1, Math.max(0, total / target));
}
