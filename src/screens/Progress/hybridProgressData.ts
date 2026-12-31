import { addCalendarDays, calendarWeekday, daysBetween, isCalendarDate } from "@/domain/calendar";
import type { ExerciseScorePoint, WorkoutSet } from "@/types";

/** The Hybrid Progress page's numbers: one period against the one before it. Display only. */

export type PeriodDays = 7 | 30 | 365;
export type PeriodWindow = { start: string; end: string; previousStart: string; previousEnd: string };

export function periodWindow(days: PeriodDays, today: string): PeriodWindow {
  const start = addCalendarDays(today, -(days - 1));
  const previousEnd = addCalendarDays(start, -1);
  return { start, end: today, previousStart: addCalendarDays(previousEnd, -(days - 1)), previousEnd };
}

const within = (date: string, start: string, end: string) => isCalendarDate(date) && date >= start && date <= end;
const ordered = (points: readonly ExerciseScorePoint[]) => [...points].sort((a, b) => a.date.localeCompare(b.date) || a.sessionId - b.sessionId);

export type LiftChange = { exerciseId: number; name: string; e1RM: number; change: number | null; values: number[] };

/**
 * The period's main lifts: the most-trained exercises across both periods. A lift's change is its best
 * e1RM this period against its best in the period before, or against its first session this period.
 */
export function liftChanges(points: readonly ExerciseScorePoint[], window: PeriodWindow, limit = 5): LiftChange[] {
  const current = ordered(points.filter((point) => within(point.date, window.start, window.end) && point.estimated1RM > 0));
  const previous = points.filter((point) => within(point.date, window.previousStart, window.previousEnd) && point.estimated1RM > 0);
  const counts = new Map<number, number>();
  for (const point of [...current, ...previous]) counts.set(point.exerciseId, (counts.get(point.exerciseId) ?? 0) + 1);
  const ids = [...new Set(current.map((point) => point.exerciseId))].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  return ids.slice(0, limit).map((exerciseId) => {
    const series = current.filter((point) => point.exerciseId === exerciseId);
    const before = previous.filter((point) => point.exerciseId === exerciseId);
    const best = Math.max(...series.map((point) => point.estimated1RM));
    const change = before.length ? best - Math.max(...before.map((point) => point.estimated1RM)) : series.length > 1 ? series[series.length - 1].estimated1RM - series[0].estimated1RM : null;
    return { exerciseId, name: series[0].exerciseName, e1RM: series[series.length - 1].estimated1RM, change, values: series.map((point) => point.estimated1RM) };
  });
}

/** Average Performance Points per session, this period against the one before, as a percent change. */
export function pointsChangePercent(points: readonly ExerciseScorePoint[], window: PeriodWindow) {
  const average = (start: string, end: string) => {
    const scores = points.filter((point) => within(point.date, start, end)).map((point) => point.score);
    return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  };
  const now = average(window.start, window.end), before = average(window.previousStart, window.previousEnd);
  return now === null || before === null || before === 0 ? null : (now / before - 1) * 100;
}

/** Sessions (distinct dates trained) in a range. */
export function sessionCount(points: readonly ExerciseScorePoint[], start: string, end: string) {
  return new Set(points.filter((point) => within(point.date, start, end)).map((point) => point.date)).size;
}

/** The chart: each trained day's average points, this period and the one before, oldest first. */
export function periodSeries(points: readonly ExerciseScorePoint[], window: PeriodWindow) {
  const series = (start: string, end: string) => {
    const days = new Map<string, number[]>();
    for (const point of points) if (within(point.date, start, end)) days.set(point.date, [...days.get(point.date) ?? [], point.score]);
    return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, scores]) => ({ date, value: scores.reduce((sum, score) => sum + score, 0) / scores.length }));
  };
  return { current: series(window.start, window.end), previous: series(window.previousStart, window.previousEnd) };
}

export type RecordRow = { exerciseId: number; sessionId: number; name: string; e1RM: number; date: string; gain: number | null };

/** Every new best e1RM (beating all earlier sessions in the same context) from start to end, newest first. */
export function recordsBetween(points: readonly ExerciseScorePoint[], start: string, end: string): RecordRow[] {
  const best = new Map<string, number>();
  const rows: RecordRow[] = [];
  for (const point of ordered(points)) {
    if (!isCalendarDate(point.date) || point.date > end || point.estimated1RM <= 0) continue;
    const key = `${point.exerciseId}:${point.comparisonKey ?? ""}:${point.metricVersion ?? ""}`;
    const prior = best.get(key);
    if (prior !== undefined && point.estimated1RM > prior + 1e-9 && point.date >= start) {
      rows.push({ exerciseId: point.exerciseId, sessionId: point.sessionId, name: point.exerciseName, e1RM: point.estimated1RM, date: point.date, gain: point.estimated1RM - prior });
    }
    if (prior === undefined || point.estimated1RM > prior) best.set(key, point.estimated1RM);
  }
  return rows.reverse();
}

const weekStart = (date: string) => addCalendarDays(date, -["mon", "tue", "wed", "thu", "fri", "sat", "sun"].indexOf(calendarWeekday(date)));

/** Weeks in a row with at least one session (this week counts once it has one), and sessions per week over the period. */
export function consistency(dates: readonly string[], today: string, days: PeriodDays) {
  const trained = new Set(dates.filter((date) => isCalendarDate(date) && date <= today));
  const weeks = new Set([...trained].map(weekStart));
  let week = weekStart(today);
  if (!weeks.has(week)) week = addCalendarDays(week, -7);
  let streak = 0;
  while (weeks.has(week)) {
    streak += 1;
    week = addCalendarDays(week, -7);
  }
  const start = addCalendarDays(today, -(days - 1));
  const inPeriod = [...trained].filter((date) => date >= start).length;
  return { streakWeeks: streak, perWeek: inPeriod / Math.max(1, daysBetween(start, today) + 1) * 7 };
}

export const repMaxCounts = [1, 3, 5, 8, 10] as const;
export type RepMax = { reps: number; weight: number; date: string } | null;

/**
 * Each lift's heaviest working set done for at least 1, 3, 5, 8 and 10 reps. Warm-ups and
 * zero-weight sets don't count. A heavier set for more reps fills every count below it.
 */
export function repMaxes(sets: readonly WorkoutSet[], sessionDates: ReadonlyMap<number, string>) {
  const byLift = new Map<number, RepMax[]>();
  for (const set of sets) {
    if (set.is_warmup || !(set.weight > 0) || !(set.reps > 0)) continue;
    const date = sessionDates.get(set.session_id);
    if (!date) continue;
    const row = byLift.get(set.exercise_id) ?? repMaxCounts.map(() => null);
    repMaxCounts.forEach((count, index) => {
      const best = row[index];
      if (set.reps >= count && (!best || set.weight > best.weight || (set.weight === best.weight && date < best.date))) row[index] = { reps: set.reps, weight: set.weight, date };
    });
    byLift.set(set.exercise_id, row);
  }
  return byLift;
}
