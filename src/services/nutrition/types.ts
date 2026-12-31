import type { CalendarDate, CalendarWeekday } from "@/domain/types";

/**
 * Nutrition records. Every record belongs to one account and is private: none of these
 * types appear in friend projections, leaderboards, split sync, telemetry or deep links.
 * Calendar dates are stored on their own, never derived from a timestamp after the fact.
 */

export type NutritionGoalMode = "track" | "gain" | "maintain" | "lose";
export type WaterUnit = "ml" | "l" | "floz";

/**
 * One effective-dated plan. A change creates a new row starting on its own date, so each
 * day is always compared with the plan that was in force then. Weekly rates are signed
 * changes per week in pounds, the body-weight storage unit (positive = gain).
 */
export type NutritionGoal = {
  id: string;
  effectiveDate: CalendarDate;
  mode: NutritionGoalMode;
  calorieTarget: number | null;
  proteinTargetG: number | null;
  waterTargetMl: number | null;
  weeklyRateMinLb: number | null;
  weeklyRateMaxLb: number | null;
  calorieStepKcal: number | null;
  revision: number;
  createdAt: string;
};

export type NutritionGoalInput = Omit<NutritionGoal, "id" | "revision" | "createdAt"> & { id?: string };

/** Device-independent preferences; guidance stays off until explicitly confirmed. */
export type NutritionPreferences = {
  waterUnit: WaterUnit;
  bottleMl: number | null;
  /** The adult confirmed adaptive suggestions are appropriate for them. */
  guidanceEnabled: boolean;
  revision: number;
};

export const defaultNutritionPreferences: NutritionPreferences = { waterUnit: "ml", bottleMl: null, guidanceEnabled: false, revision: 0 };

export type FoodEntry = {
  id: string;
  date: CalendarDate;
  name: string | null;
  /** Null means unknown, never zero. */
  kcal: number | null;
  proteinG: number | null;
  createdAt: string;
  updatedAt: string;
  revision: number;
};

/** A template only. Logging it again creates an independent entry snapshot. */
export type FoodFavorite = {
  id: string;
  name: string;
  kcal: number | null;
  proteinG: number | null;
  updatedAt: string;
  revision: number;
};

export type DayCompletion = {
  date: CalendarDate;
  caloriesComplete: boolean;
  proteinComplete: boolean;
  revision: number;
};

export type Drink = {
  /** Client-generated, so a retried request never adds a second drink. */
  id: string;
  date: CalendarDate;
  loggedAt: string;
  volumeMl: number;
};

/** A versioned snapshot of a routine; the newest version on or before a date applies. */
export type SupplementRoutineVersion = {
  routineId: string;
  effectiveDate: CalendarDate;
  name: string;
  /** Kept exactly as entered; units are never converted. */
  amount: string | null;
  unit: string | null;
  weekdays: CalendarWeekday[];
  /** Named slots such as "morning". An empty list means one unnamed daily slot. */
  slots: string[];
  note: string | null;
  archived: boolean;
  createdAt: string;
};

export type SupplementRoutine = { id: string; versions: SupplementRoutineVersion[] };

export type SupplementStatus = "taken" | "skipped";

export type SupplementEvent = {
  id: string;
  date: CalendarDate;
  /** Null for a one-off intake, which never counts toward the schedule. */
  routineId: string | null;
  /** The scheduled slot ("" for a routine's single unnamed slot); null for a one-off. */
  slot: string | null;
  status: SupplementStatus;
  recordedAt: string;
  /** Snapshot taken when recorded, so later routine edits never rewrite history. */
  name: string;
  amount: string | null;
  unit: string | null;
};

export type ReviewDecisionKind = "applied" | "kept" | "dismissed";

export type ReviewDecision = {
  weekStart: CalendarDate;
  algorithmVersion: string;
  goalId: string | null;
  goalRevision: number | null;
  evidenceKey: string;
  action: string;
  decision: ReviewDecisionKind;
  decidedAt: string;
};

/** Everything one calendar day holds. */
export type NutritionDay = {
  date: CalendarDate;
  entries: FoodEntry[];
  completion: DayCompletion | null;
  drinks: Drink[];
  supplementEvents: SupplementEvent[];
};

/** Account-level records loaded once per account, independent of a day. */
export type NutritionSetup = {
  goals: NutritionGoal[];
  preferences: NutritionPreferences;
  favorites: FoodFavorite[];
  routines: SupplementRoutine[];
  decisions: ReviewDecision[];
};

/** A day's aggregates for charts, history and the weekly review. */
export type NutritionDaySummary = {
  date: CalendarDate;
  entryCount: number;
  kcal: number | null;
  proteinG: number | null;
  kcalUnknownCount: number;
  proteinUnknownCount: number;
  caloriesComplete: boolean;
  proteinComplete: boolean;
  waterMl: number;
  drinkCount: number;
  supplementEvents: SupplementEvent[];
};
