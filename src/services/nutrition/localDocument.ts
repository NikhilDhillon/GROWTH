import { isCalendarDate } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import { completionEligibility, foodLimits, invalidateCompletion, reopenedMetrics } from "./food";
import { waterLimits } from "./water";
import type { DayCompletion, Drink, FoodEntry, FoodFavorite, NutritionGoal, NutritionGoalInput, NutritionPreferences, ReviewDecision, SupplementEvent, SupplementRoutineVersion } from "./types";
import { defaultNutritionPreferences } from "./types";

/**
 * The local preview's nutrition records for one account. These pure operations mirror the
 * database rules (constraints, triggers and RPCs in the nutrition migration) so the preview
 * and the cloud behave the same; tests run against both.
 */
export type NutritionDocument = {
  version: 1;
  goals: NutritionGoal[];
  preferences: NutritionPreferences;
  entries: FoodEntry[];
  favorites: FoodFavorite[];
  completions: DayCompletion[];
  drinks: Drink[];
  routineVersions: SupplementRoutineVersion[];
  supplementEvents: SupplementEvent[];
  decisions: ReviewDecision[];
};

export class NutritionConflictError extends Error {
  constructor(message: string) { super(message); this.name = "NutritionConflictError"; }
}

export function emptyNutritionDocument(): NutritionDocument {
  return { version: 1, goals: [], preferences: { ...defaultNutritionPreferences }, entries: [], favorites: [], completions: [], drinks: [], routineVersions: [], supplementEvents: [], decisions: [] };
}

export function parseNutritionDocument(raw: string | null): NutritionDocument {
  if (!raw) return emptyNutritionDocument();
  const parsed = JSON.parse(raw) as Partial<NutritionDocument>;
  if (!parsed || typeof parsed !== "object" || parsed.version !== 1) throw new Error("Stored nutrition records could not be read. Nothing was changed.");
  return { ...emptyNutritionDocument(), ...parsed, preferences: { ...defaultNutritionPreferences, ...parsed.preferences } };
}

function assertDate(date: unknown): asserts date is CalendarDate {
  if (!isCalendarDate(date)) throw new Error("Choose a real calendar date.");
}

function assertFoodValues(kcal: number | null, proteinG: number | null) {
  for (const [value, max] of [[kcal, foodLimits.kcal], [proteinG, foodLimits.proteinG]] as const) {
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > max)) throw new Error("Food amounts must be between zero and a realistic maximum.");
  }
  if (kcal === null && proteinG === null) throw new Error("Enter calories, protein or both.");
  if ((kcal ?? 0) <= 0 && (proteinG ?? 0) <= 0) throw new Error("Enter a positive amount for at least one.");
}

function reopen(doc: NutritionDocument, date: CalendarDate, reopened: { calories: boolean; protein: boolean }) {
  doc.completions = doc.completions.map((completion) => completion.date === date ? invalidateCompletion(completion, reopened)! : completion);
}

/**
 * Creates or edits a food entry. A new entry with an existing id is a retry and returns the
 * stored entry unchanged; an edit must name the revision it was based on.
 */
export function saveFoodEntry(doc: NutritionDocument, input: { id: string; date: CalendarDate; name: string | null; kcal: number | null; proteinG: number | null; expectedRevision: number | null }, now: string) {
  assertDate(input.date);
  assertFoodValues(input.kcal, input.proteinG);
  const existing = doc.entries.find((entry) => entry.id === input.id) ?? null;
  if (input.expectedRevision === null) {
    if (existing) return existing;
    const entry: FoodEntry = { id: input.id, date: input.date, name: input.name, kcal: input.kcal, proteinG: input.proteinG, createdAt: now, updatedAt: now, revision: 1 };
    doc.entries.push(entry);
    reopen(doc, input.date, reopenedMetrics(null, entry));
    return entry;
  }
  if (!existing) throw new NutritionConflictError("This entry was deleted elsewhere. Your values are still here to save as a new entry.");
  if (existing.revision !== input.expectedRevision) throw new NutritionConflictError("This entry changed elsewhere. Reload it before saving; your values are still here.");
  const entry: FoodEntry = { ...existing, date: input.date, name: input.name, kcal: input.kcal, proteinG: input.proteinG, updatedAt: now, revision: existing.revision + 1 };
  doc.entries = doc.entries.map((item) => item.id === entry.id ? entry : item);
  if (existing.date !== entry.date) { reopen(doc, existing.date, { calories: true, protein: true }); reopen(doc, entry.date, { calories: true, protein: true }); }
  else reopen(doc, entry.date, reopenedMetrics(existing, entry));
  return entry;
}

export function deleteFoodEntry(doc: NutritionDocument, id: string, expectedRevision: number) {
  const existing = doc.entries.find((entry) => entry.id === id);
  if (!existing) return null;
  if (existing.revision !== expectedRevision) throw new NutritionConflictError("This entry changed elsewhere. Reload before deleting it.");
  doc.entries = doc.entries.filter((entry) => entry.id !== id);
  reopen(doc, existing.date, { calories: true, protein: true });
  return existing;
}

/** Restores a deleted entry exactly (Undo). */
export function restoreFoodEntry(doc: NutritionDocument, entry: FoodEntry, now: string) {
  if (doc.entries.some((item) => item.id === entry.id)) return;
  doc.entries.push({ ...entry, updatedAt: now, revision: entry.revision + 1 });
  reopen(doc, entry.date, { calories: true, protein: true });
}

export function setCompletion(doc: NutritionDocument, date: CalendarDate, patch: { calories?: boolean; protein?: boolean }, now: string) {
  assertDate(date);
  const entries = doc.entries.filter((entry) => entry.date === date);
  if (patch.calories && !completionEligibility(entries, "kcal").eligible) throw new Error("Calories can be confirmed only when every food entry has calories.");
  if (patch.protein && !completionEligibility(entries, "proteinG").eligible) throw new Error("Protein can be confirmed only when every food entry has protein.");
  const existing = doc.completions.find((completion) => completion.date === date);
  const next: DayCompletion = {
    date, caloriesComplete: patch.calories ?? existing?.caloriesComplete ?? false, proteinComplete: patch.protein ?? existing?.proteinComplete ?? false,
    revision: (existing?.revision ?? 0) + 1
  };
  doc.completions = [...doc.completions.filter((completion) => completion.date !== date), next];
  void now;
  return next;
}

/** Retry-safe: a repeated id returns the drink already stored. */
export function addDrink(doc: NutritionDocument, drink: Drink) {
  assertDate(drink.date);
  if (!Number.isFinite(drink.volumeMl) || drink.volumeMl <= 0 || drink.volumeMl > waterLimits.maxDrinkMl) throw new Error("Enter a drink between zero and 5 L.");
  const existing = doc.drinks.find((item) => item.id === drink.id);
  if (existing) return existing;
  doc.drinks.push(drink);
  return drink;
}

export function updateDrink(doc: NutritionDocument, id: string, volumeMl: number) {
  if (!Number.isFinite(volumeMl) || volumeMl <= 0 || volumeMl > waterLimits.maxDrinkMl) throw new Error("Enter a drink between zero and 5 L.");
  const existing = doc.drinks.find((item) => item.id === id);
  if (!existing) throw new NutritionConflictError("This drink was removed elsewhere.");
  const next = { ...existing, volumeMl };
  doc.drinks = doc.drinks.map((item) => item.id === id ? next : item);
  return next;
}

export function deleteDrink(doc: NutritionDocument, id: string) {
  doc.drinks = doc.drinks.filter((item) => item.id !== id);
}

export function saveFavorite(doc: NutritionDocument, favorite: Omit<FoodFavorite, "revision" | "updatedAt">, now: string) {
  assertFoodValues(favorite.kcal, favorite.proteinG);
  const existing = doc.favorites.find((item) => item.id === favorite.id);
  const next: FoodFavorite = { ...favorite, updatedAt: now, revision: (existing?.revision ?? 0) + 1 };
  doc.favorites = [...doc.favorites.filter((item) => item.id !== favorite.id), next];
  return next;
}

export function deleteFavorite(doc: NutritionDocument, id: string) {
  doc.favorites = doc.favorites.filter((item) => item.id !== id);
}

/**
 * Saves the plan starting on a date. A change on the same start date replaces that row after a
 * revision check; earlier rows are never rewritten.
 */
export function saveGoal(doc: NutritionDocument, input: NutritionGoalInput & { id: string }, expectedRevision: number | null, now: string) {
  assertDate(input.effectiveDate);
  const sameDate = doc.goals.find((goal) => goal.effectiveDate === input.effectiveDate);
  if (sameDate && sameDate.revision !== expectedRevision) throw new NutritionConflictError("Your goals changed elsewhere. Reload them before saving.");
  const goal: NutritionGoal = { ...input, id: sameDate?.id ?? input.id, revision: (sameDate?.revision ?? 0) + 1, createdAt: sameDate?.createdAt ?? now };
  doc.goals = [...doc.goals.filter((item) => item.effectiveDate !== input.effectiveDate), goal];
  return goal;
}

export function savePreferences(doc: NutritionDocument, preferences: Omit<NutritionPreferences, "revision">, expectedRevision: number) {
  if (doc.preferences.revision !== expectedRevision) throw new NutritionConflictError("Your nutrition settings changed elsewhere. Reload them before saving.");
  doc.preferences = { ...preferences, revision: expectedRevision + 1 };
  return doc.preferences;
}

/** A routine edit is a new version from its effective date; earlier versions stay. */
export function saveRoutineVersion(doc: NutritionDocument, version: SupplementRoutineVersion) {
  assertDate(version.effectiveDate);
  doc.routineVersions = [...doc.routineVersions.filter((item) => !(item.routineId === version.routineId && item.effectiveDate === version.effectiveDate)), version];
  return version;
}

/** One status per scheduled slot and day; marking again replaces it. */
export function recordSupplement(doc: NutritionDocument, event: SupplementEvent) {
  assertDate(event.date);
  if (event.routineId !== null) {
    if (!doc.routineVersions.some((version) => version.routineId === event.routineId)) throw new Error("This supplement routine no longer exists.");
    const existing = doc.supplementEvents.find((item) => item.date === event.date && item.routineId === event.routineId && item.slot === event.slot);
    if (existing && existing.id !== event.id) doc.supplementEvents = doc.supplementEvents.filter((item) => item.id !== existing.id);
  }
  doc.supplementEvents = [...doc.supplementEvents.filter((item) => item.id !== event.id), event];
  return event;
}

export function clearSupplement(doc: NutritionDocument, id: string) {
  doc.supplementEvents = doc.supplementEvents.filter((item) => item.id !== id);
}

/**
 * Records a review decision; applying adds the new goal in the same step. A week already
 * applied returns the stored decision, so a second tap never changes a target twice.
 */
export function decideReview(doc: NutritionDocument, decision: ReviewDecision, newGoal: (NutritionGoalInput & { id: string }) | null, expectedGoal: { id: string; revision: number } | null, now: string) {
  const existing = doc.decisions.find((item) => item.weekStart === decision.weekStart);
  if (existing?.decision === "applied") return { decision: existing, goal: null };
  if (decision.decision === "applied") {
    if (!newGoal) throw new Error("Applying a change needs the new goal.");
    const current = [...doc.goals].filter((goal) => goal.effectiveDate < newGoal.effectiveDate).sort((left, right) => right.effectiveDate.localeCompare(left.effectiveDate))[0] ?? null;
    if (!current || !expectedGoal || current.id !== expectedGoal.id || current.revision !== expectedGoal.revision) throw new NutritionConflictError("Your goal changed since this review. Reload the review before applying.");
    if (doc.goals.some((goal) => goal.effectiveDate >= newGoal.effectiveDate)) throw new NutritionConflictError("A newer goal already exists. Reload the review before applying.");
  }
  const goal = decision.decision === "applied" && newGoal ? saveGoal(doc, newGoal, null, now) : null;
  doc.decisions = [...doc.decisions.filter((item) => item.weekStart !== decision.weekStart), decision];
  return { decision, goal };
}
