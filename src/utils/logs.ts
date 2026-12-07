import { ExerciseLoadType, getExerciseLoadType } from "@/constants/exercises";
import { Exercise, ExerciseScorePoint, MachineProfile, UnitSystem, WorkoutSession, WorkoutSet } from "@/types";
import { formatWeight } from "@/utils/units";

export type PreviousLog = {
  date: string;
  sessionId: number;
  exerciseId: number;
  exerciseName: string;
  machineProfileId?: string | null;
  machineProfileLabel?: string | null;
  sets: string[];
  /** Observed sets in set order, for visual summaries. */
  rawSets: Array<{ reps: number; weight: number; isWarmup: boolean }>;
  loadType: ExerciseLoadType;
  score: number;
  point?: ExerciseScorePoint;
};

export function buildPreviousLogs(input: { exerciseId?: number; exercises: Exercise[]; sessions: WorkoutSession[]; sets: WorkoutSet[]; points: ExerciseScorePoint[]; unitSystem: UnitSystem; machineProfiles?: MachineProfile[] }) {
  const sessionById = new Map(input.sessions.map((session) => [session.id, session]));
  const exerciseById = new Map(input.exercises.map((exercise) => [exercise.id, exercise]));
  const machineProfileById = new Map((input.machineProfiles ?? []).map((profile) => [profile.id, profile]));
  // One pass with a Map: rebuilding an object per set made this quadratic in the number of sets,
  // and History and Progress run it on render.
  const grouped = new Map<number, { date: string; sessionId: number; exerciseId: number; machineProfileId?: string | null; sets: string[]; rawSets: PreviousLog["rawSets"] }>();
  const ordered = input.sets
    .filter((set) => !input.exerciseId || set.exercise_id === input.exerciseId)
    .sort((a, b) => a.session_id - b.session_id || a.set_number - b.set_number);
  for (const set of ordered) {
    let group = grouped.get(set.session_id);
    if (!group) {
      const session = sessionById.get(set.session_id);
      group = { date: session?.workout_date ?? set.created_at.slice(0, 10), sessionId: set.session_id, exerciseId: set.exercise_id,
        machineProfileId: session?.machine_profile_id ?? null, sets: [], rawSets: [] };
      grouped.set(set.session_id, group);
    }
    group.sets.push(`${set.is_warmup ? "Warm-up: " : ""}${formatLoggedLoad(set.weight, getExerciseLoadType(exerciseById.get(set.exercise_id) ?? ""), input.unitSystem)} x ${set.reps}`);
    group.rawSets.push({ reps: set.reps, weight: set.weight, isWarmup: Boolean(set.is_warmup) });
  }

  const pointBySession = new Map<number, ExerciseScorePoint>();
  for (const point of input.points) if (!pointBySession.has(point.sessionId)) pointBySession.set(point.sessionId, point);
  return [...grouped.values()]
    .map((log): PreviousLog => {
      const point = pointBySession.get(log.sessionId);
      const exercise = exerciseById.get(log.exerciseId);
      const exerciseName = exercise?.name ?? "Exercise";
      return {
        ...log,
        exerciseName,
        loadType: getExerciseLoadType(exercise ?? exerciseName),
        machineProfileLabel: log.machineProfileId ? machineProfileById.get(log.machineProfileId)?.label ?? null : null,
        score: point?.performancePoints ?? 0,
        point
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.sessionId - a.sessionId);
}

export function formatLoggedLoad(weight: number, loadType: ExerciseLoadType, unitSystem: UnitSystem) {
  if (loadType === "machine_stack") {
    return `Stack ${formatWeight(weight, unitSystem)}`;
  }
  if (loadType === "bodyweight_plus_load") {
    return weight === 0 ? "Body weight" : `Body weight + ${formatWeight(weight, unitSystem)}`;
  }
  if (loadType === "bodyweight_minus_assistance") {
    return weight === 0 ? "Body weight" : `Body weight - ${formatWeight(weight, unitSystem)} assistance`;
  }
  return formatWeight(weight, unitSystem);
}
