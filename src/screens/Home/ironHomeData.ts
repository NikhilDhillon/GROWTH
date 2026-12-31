import { addCalendarDays, calendarWeekday, daysBetween, isCalendarDate } from "@/domain/calendar";
import type { ExerciseScorePoint, TrainingSplitDay } from "@/types";
import { sessionVerdict, type SessionVerdictKind } from "@/services/strength/sessionVerdict";

const weekOrder = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export type WeekSegment = { key: string; label: string; date: string; state: "trained" | "today" | "planned" | "rest"; /** The split has training on this day, whatever else is true of it. */ planned: boolean };

/**
 * TRAIN's week bar: this week Monday to Sunday, read from the dates workouts were logged.
 * Display only; it never changes the split or the history.
 */
export function weekSegments(days: readonly TrainingSplitDay[], trainedDates: ReadonlySet<string>, today: string): WeekSegment[] {
  if (!isCalendarDate(today)) return [];
  const offset = weekOrder.indexOf(calendarWeekday(today));
  const monday = addCalendarDays(today, -Math.max(0, offset));
  return weekOrder.map((key, index) => {
    const date = addCalendarDays(monday, index);
    const day = days.find((item) => item.key === key);
    const state = trainedDates.has(date) ? "trained" : date === today ? "today" : day?.muscles.length ? "planned" : "rest";
    return { key, label: day?.label ?? key, date, state, planned: Boolean(day?.muscles.length) };
  });
}

/** "Day 2 of 5": where today sits among this week's training days, or null on a rest day. */
export function trainingDayPosition(days: readonly TrainingSplitDay[], todayKey: string | undefined) {
  const training = weekOrder.filter((key) => days.some((day) => day.key === key && day.muscles.length));
  const index = todayKey ? training.indexOf(todayKey) : -1;
  return index < 0 ? null : { day: index + 1, of: training.length };
}

export type MainLift = { exerciseId: number; name: string; e1RM: number; delta: number; values: number[] };

/**
 * TRAIN's four main lifts: the exercises trained most often in the last 90 days, with their
 * latest e1RM, the change over the window and the points for a sparkline.
 */
export function mainLifts(points: readonly ExerciseScorePoint[], today: string, limit = 4, windowDays = 90): MainLift[] {
  if (!isCalendarDate(today)) return [];
  const recent = points.filter((point) => isCalendarDate(point.date) && point.date <= today && daysBetween(point.date, today) <= windowDays && point.estimated1RM > 0);
  const byExercise = new Map<number, ExerciseScorePoint[]>();
  for (const point of recent) byExercise.set(point.exerciseId, [...byExercise.get(point.exerciseId) ?? [], point]);
  return [...byExercise.values()]
    .map((series) => series.sort((a, b) => a.date.localeCompare(b.date) || a.sessionId - b.sessionId))
    .sort((a, b) => b.length - a.length || b[b.length - 1].estimated1RM - a[a.length - 1].estimated1RM)
    .slice(0, limit)
    .map((series) => {
      const latest = series[series.length - 1];
      return { exerciseId: latest.exerciseId, name: latest.exerciseName, e1RM: latest.estimated1RM, delta: latest.estimated1RM - series[0].estimated1RM, values: series.map((point) => point.estimated1RM) };
    });
}

/** The best e1RM ever recorded for one exercise, or null before its first session. */
export function bestE1RM(points: readonly ExerciseScorePoint[], exerciseId: number) {
  let best: number | null = null;
  for (const point of points) if (point.exerciseId === exerciseId && point.estimated1RM > 0 && (best === null || point.estimated1RM > best)) best = point.estimated1RM;
  return best;
}

/** An SVG path through the values, scaled into width × height; flat when every value matches. */
export function sparkPath(values: readonly number[], width: number, height: number) {
  if (values.length < 2) return "";
  const min = Math.min(...values), max = Math.max(...values), span = max - min;
  return values.map((value, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = span ? height - ((value - min) / span) * height : height / 2;
    return `${index ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
}

export type Highlight = { exerciseId: number; name: string; kind: Extract<SessionVerdictKind, "new_best" | "improved">; e1RM: number; date: string };

/**
 * Today's "Since last week": up to two lifts whose sessions in the last 7 days were a new best or
 * improved on their recent average, new bests first. One row per lift, its latest such session.
 */
export function sinceLastWeek(points: readonly ExerciseScorePoint[], today: string, limit = 2): Highlight[] {
  if (!isCalendarDate(today)) return [];
  const byLift = new Map<number, Highlight>();
  const ordered = [...points].sort((a, b) => a.date.localeCompare(b.date) || a.sessionId - b.sessionId);
  for (const point of ordered) {
    if (!isCalendarDate(point.date) || point.date > today || daysBetween(point.date, today) > 7) continue;
    const prior = ordered.filter((other) => other.exerciseId === point.exerciseId && other.comparisonKey === point.comparisonKey && other.metricVersion === point.metricVersion
      && (other.date < point.date || (other.date === point.date && other.sessionId < point.sessionId)));
    const verdict = sessionVerdict(point, prior);
    if (verdict.kind !== "new_best" && verdict.kind !== "improved") continue;
    const existing = byLift.get(point.exerciseId);
    // A new best outranks an improvement for the same lift; otherwise the later session wins.
    if (existing && existing.kind === "new_best" && verdict.kind !== "new_best") continue;
    byLift.set(point.exerciseId, { exerciseId: point.exerciseId, name: point.exerciseName, kind: verdict.kind, e1RM: point.estimated1RM, date: point.date });
  }
  return [...byLift.values()]
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "new_best" ? -1 : 1) || b.date.localeCompare(a.date))
    .slice(0, limit);
}

/** "about 55 min": planned working sets at roughly three and a half minutes each, to the nearest 5. */
export function estimatedMinutes(workingSets: number) {
  return Math.max(10, Math.round((workingSets * 3.5) / 5) * 5);
}
