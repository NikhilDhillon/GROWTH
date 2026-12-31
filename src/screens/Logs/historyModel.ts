import type { ExerciseLoadType } from "@/constants/exercises";
import { addCalendarDays, calendarWeekday, isCalendarDate } from "@/domain/calendar";
import type { Workout } from "@/domain/types";
import { formatDay } from "@/utils/date";
import type { PreviousLog } from "@/utils/logs";
import { finishedWorkoutTitle } from "@/utils/workoutTitle";
import { formatWeightInput, weightFromStorageUnit } from "@/utils/units";
import type { LoggedSetDraft, UnitSystem } from "@/types";

/** One line of History: a workout, or the exercises logged on their own that day. */
export type HistoryRow = {
  key: string;
  /** What the workout page opens: a workout's id, the id of an exercise logged on its own, or "day:2026-12-22". */
  workoutId: string;
  date: string | null;
  title: string;
  minutes: number | null;
  exercises: number;
  sets: number;
  volumeLb: number;
  records: number;
  active: boolean;
};

export function buildHistoryRows({ workouts, logs, records, muscleOf }: {
  workouts: readonly Workout[];
  logs: readonly PreviousLog[];
  /** Sessions that set a new best. */
  records: (sessionId: number) => boolean;
  muscleOf: (exerciseId: number) => string | undefined;
}): HistoryRow[] {
  const logById = new Map(logs.map((log) => [log.sessionId, log]));
  const row = (workoutId: string, date: string | null, entries: PreviousLog[], workout?: Workout): HistoryRow => {
    const working = entries.flatMap((log) => log.rawSets.filter((set) => !set.isWarmup));
    const trained = [...new Set(entries.map((log) => muscleOf(log.exerciseId)).filter((name): name is string => Boolean(name)))].slice(0, 3);
    const started = Date.parse(workout?.startedAt ?? ""), finished = Date.parse(workout?.finishedAt ?? "");
    return {
      key: workoutId, workoutId, date: date && isCalendarDate(date) ? date : null,
      title: finishedWorkoutTitle(workout?.label, workout?.plannedMuscles, trained),
      minutes: finished >= started ? Math.max(1, Math.round((finished - started) / 60000)) : null,
      exercises: entries.length, sets: working.length,
      volumeLb: working.reduce((total, set) => total + set.weight * set.reps, 0),
      records: entries.filter((log) => records(log.sessionId)).length,
      active: workout?.status === "active"
    };
  };
  const rows: HistoryRow[] = [];
  const loose = new Map<string, PreviousLog[]>();
  const looseId = new Map<number, string>();
  for (const workout of workouts) {
    const entries = workout.entryIds.map((id) => logById.get(id)).filter((log): log is PreviousLog => Boolean(log));
    if (workout.kind === "guided") rows.push(row(workout.id, workout.workoutDate, entries, workout));
    else for (const log of entries) { loose.set(log.date, [...loose.get(log.date) ?? [], log]); looseId.set(log.sessionId, workout.id); }
  }
  for (const [date, entries] of loose) {
    if (entries.length > 1 && isCalendarDate(date)) rows.push(row(`day:${date}`, date, entries));
    else for (const log of entries) rows.push(({ ...row(looseId.get(log.sessionId)!, date, [log]), title: log.exerciseName }));
  }
  return rows.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || Number(b.active) - Number(a.active));
}

const weekdayOrder = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const weekStart = (date: string) => addCalendarDays(date, -weekdayOrder.indexOf(calendarWeekday(date)));

/** "This week", "Last week", then "Dec 1 – 7" and "Dec 29 – Jan 4, 2026". */
export function weekTitle(start: string | null, today: string) {
  if (!start) return "No date";
  if (start === weekStart(today)) return "This week";
  if (start === addCalendarDays(weekStart(today), -7)) return "Last week";
  const end = addCalendarDays(start, 6);
  const text = (date: string, options: Intl.DateTimeFormatOptions) => formatDay(date, options);
  const from = text(start, { month: "short", day: "numeric" });
  const to = start.slice(0, 7) === end.slice(0, 7) ? text(end, { day: "numeric" }) : text(end, { month: "short", day: "numeric" });
  return `${from} – ${to}${end.slice(0, 4) === today.slice(0, 4) ? "" : `, ${end.slice(0, 4)}`}`;
}

export function groupByWeek(rows: readonly HistoryRow[]) {
  const weeks = new Map<string | null, HistoryRow[]>();
  for (const row of rows) {
    const key = row.date ? weekStart(row.date) : null;
    weeks.set(key, [...weeks.get(key) ?? [], row]);
  }
  return [...weeks];
}

/** A load for tight rows, without its unit: "215", "BW", "BW + 25", "BW − 40". */
export function shortLoad(weightLb: number, loadType: ExerciseLoadType, unit: UnitSystem) {
  const value = formatWeightInput(weightLb, unit);
  if (loadType === "bodyweight_plus_load") return weightLb === 0 ? "BW" : `BW + ${value}`;
  if (loadType === "bodyweight_minus_assistance") return weightLb === 0 ? "BW" : `BW − ${value}`;
  return value;
}

/** "215 × 8, 8, 6 · 205 × 8": the counted sets, with repeated loads said once. */
export function setsLine(sets: ReadonlyArray<{ weight: number; reps: number; isWarmup: boolean }>, loadType: ExerciseLoadType, unit: UnitSystem) {
  const groups: Array<{ load: string; reps: number[] }> = [];
  for (const set of sets) {
    if (set.isWarmup) continue;
    const load = shortLoad(set.weight, loadType, unit);
    const last = groups[groups.length - 1];
    if (last?.load === load) last.reps.push(set.reps);
    else groups.push({ load, reps: [set.reps] });
  }
  return groups.map((group) => `${group.load} × ${group.reps.join(", ")}`).join(" · ");
}

/** What the weight column means for each kind of exercise. */
export function weightColumn(loadType: ExerciseLoadType, unit: UnitSystem) {
  return loadType === "machine_stack" ? "Stack" : loadType === "bodyweight_plus_load" ? `Added ${unit}` : loadType === "bodyweight_minus_assistance" ? `Assist ${unit}` : `Weight, ${unit}`;
}

/**
 * A correction only changes what was retyped. In the other unit a saved 185 lb reads "83.9 kg", so an
 * untouched box is saved at its original weight instead of the rounded one.
 */
export function keepUntouchedWeights(sets: readonly LoggedSetDraft[], originals: ReadonlyArray<{ weight: number }>, unit: UnitSystem): LoggedSetDraft[] {
  const shown = originals.map((set) => formatWeightInput(set.weight, unit));
  return sets.map((set, index) => {
    const at = shown[index] === set.weight ? index : shown.indexOf(set.weight);
    return at < 0 ? { ...set } : { ...set, weight: String(weightFromStorageUnit(originals[at].weight, unit)) };
  });
}
