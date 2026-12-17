import type { ExerciseTargets, LoggedSetDraft } from "@/types";
import { plannedSuggestion } from "./setCapture";

const setLimits = { min: 1, max: 10 };
const repLimits = { min: 1, max: 100 };
const restLimits = { min: 15, max: 900 };
const noteLimit = 280;

function wholeNumber(value: unknown, limits: { min: number; max: number }) {
  return typeof value === "number" && Number.isInteger(value) && value >= limits.min && value <= limits.max ? value : undefined;
}

/** The valid targets in a stored entry; anything missing or out of range is left out. */
export function normalizeExerciseTargets(value: unknown): ExerciseTargets {
  if (!value || typeof value !== "object") return {};
  const input = value as Record<string, unknown>;
  const sets = wholeNumber(input.sets, setLimits);
  let repsMin = wholeNumber(input.repsMin, repLimits);
  let repsMax = wholeNumber(input.repsMax, repLimits);
  if (repsMin !== undefined && repsMax !== undefined && repsMin > repsMax) [repsMin, repsMax] = [repsMax, repsMin];
  const restSeconds = wholeNumber(input.restSeconds, restLimits);
  const note = typeof input.note === "string" ? input.note.trim().slice(0, noteLimit) : "";
  return {
    ...(sets !== undefined ? { sets } : {}),
    ...(repsMin !== undefined ? { repsMin } : {}),
    ...(repsMax !== undefined ? { repsMax } : {}),
    ...(restSeconds !== undefined ? { restSeconds } : {}),
    ...(note ? { note } : {})
  };
}

export function hasExerciseTargets(targets: ExerciseTargets | null | undefined) {
  return Boolean(targets && Object.keys(normalizeExerciseTargets(targets)).length);
}

export function sameExerciseTargets(left: ExerciseTargets, right: ExerciseTargets) {
  const a = normalizeExerciseTargets(left);
  const b = normalizeExerciseTargets(right);
  return a.sets === b.sets && a.repsMin === b.repsMin && a.repsMax === b.repsMax && a.restSeconds === b.restSeconds && a.note === b.note;
}

/**
 * Fits an exercise's prefilled rows to its planned working-set count. Warm-ups stay;
 * extra working rows are dropped from the end, and missing ones repeat the last
 * working row's suggestion (or start empty when there is none).
 */
export function withTargetSetCount(sets: readonly LoggedSetDraft[], count: number | undefined): LoggedSetDraft[] {
  if (count === undefined || !Number.isInteger(count) || count < 1) return [...sets];
  const working = sets.filter((set) => !set.isWarmup).length;
  if (working === count) return [...sets];
  if (working > count) {
    let kept = 0;
    return sets.filter((set) => set.isWarmup || ++kept <= count);
  }
  const last = [...sets].reverse().find((set) => !set.isWarmup);
  const extra = Array.from({ length: count - working }, () => last ? plannedSuggestion({ reps: last.reps, weight: last.weight }) : { reps: "", weight: "" });
  return [...sets, ...extra];
}

/** "5–8 reps", "8+ reps", "up to 12 reps" or null. */
export function formatRepRange(targets: ExerciseTargets) {
  const { repsMin, repsMax } = targets;
  if (repsMin !== undefined && repsMax !== undefined) return repsMin === repsMax ? `${repsMin} ${repsMin === 1 ? "rep" : "reps"}` : `${repsMin}–${repsMax} reps`;
  if (repsMin !== undefined) return `${repsMin}+ reps`;
  if (repsMax !== undefined) return `up to ${repsMax} reps`;
  return null;
}

/** "90 s", "3 min", "2.5 min". */
export function formatRestTarget(seconds: number) {
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60} min`;
  if (seconds >= 120 && seconds % 30 === 0) return `${seconds / 60} min`;
  return `${seconds} s`;
}

/** The line flow mode shows under the exercise name, e.g. "4 × 5–8 reps · 3 min rest". */
export function exerciseTargetSummary(targets: ExerciseTargets | null | undefined) {
  if (!targets) return null;
  const clean = normalizeExerciseTargets(targets);
  const reps = formatRepRange(clean);
  const work = clean.sets !== undefined ? reps ? `${clean.sets} × ${reps}` : `${clean.sets} ${clean.sets === 1 ? "set" : "sets"}` : reps;
  const rest = clean.restSeconds !== undefined ? `${formatRestTarget(clean.restSeconds)} rest` : null;
  return [work, rest].filter(Boolean).join(" · ") || null;
}
