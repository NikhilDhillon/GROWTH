import type { MachineProfile, UnitSystem, WorkoutSet } from "@/types";

/** How many working sets a saved exercise has: from the workout when it still holds them, else from the log. */
export function savedWorkingSets(entry: { sessionId?: number | string | null; exerciseId: number; sets: ReadonlyArray<{ isWarmup?: boolean }> }, logged: readonly WorkoutSet[]) {
  if (entry.sets.length) return entry.sets.filter((set) => !set.isWarmup).length;
  return logged.filter((set) => set.session_id === entry.sessionId && set.exercise_id === entry.exerciseId && !set.is_warmup).length;
}

/** The reps an upcoming set shows when nothing prescribes them: the same set last time, else the last one done, else the set in hand. */
export function pendingReps(previous: ReadonlyArray<{ reps: number }>, index: number, current: number | undefined) {
  return previous[index]?.reps ?? previous.at(-1)?.reps ?? current ?? 0;
}

/** Last session's sets on one line, naming each weight once: "205 lb × 7, 6, 5", "100 kg × 5 · 90 kg × 8, 8", "12, 10 reps". */
export function lastTimeLine(sets: ReadonlyArray<{ weight: number; reps: number }>, unit: UnitSystem, bodyweight: "none" | "alone" | "added" = "none") {
  const runs: Array<{ weight: number; reps: number[] }> = [];
  for (const set of sets) {
    const run = runs.at(-1);
    if (run && run.weight === set.weight) run.reps.push(set.reps);
    else runs.push({ weight: set.weight, reps: [set.reps] });
  }
  return runs.map(({ weight, reps }) => bodyweight !== "none" && weight === 0 ? `${reps.join(", ")} reps`
    : `${bodyweight === "added" ? "+" : ""}${Math.round(weight * 100) / 100} ${unit} × ${reps.join(", ")}`).join(" · ") || null;
}

/** "Plate 8 on the stack", only when the machine's own profile says how heavy its plates are and the load lands on one. */
export function stackPlateNote(load: number, profile: Pick<MachineProfile, "stackUnit" | "increment"> | null | undefined, unit: UnitSystem) {
  if (!profile || profile.stackUnit !== unit || !(profile.increment >= 5) || !(load > 0)) return null;
  const plate = load / profile.increment;
  return Math.abs(plate - Math.round(plate)) < 1e-6 ? `Plate ${Math.round(plate)} on the stack` : null;
}

const starters = ["Barbell Bench Press", "Back Squat", "Lat Pulldown", "Leg Press", "Seated Dumbbell Shoulder Press", "Seated Cable Row"];

/** Well-known lifts for a first workout, in this order; any the catalogue lacks are skipped. */
export function starterExercises<T extends { name: string }>(exercises: readonly T[]) {
  return starters.flatMap((name) => exercises.find((exercise) => exercise.name === name) ?? []);
}
