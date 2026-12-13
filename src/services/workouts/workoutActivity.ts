/** What the iPhone's workout Live Activity shows. Times are epoch milliseconds. */
export type WorkoutActivityState = {
  /** "Chest / Triceps" */
  workoutName: string;
  startedAt: number;
  /** "Barbell Bench Press" */
  exercise: string;
  /** "SET 2 OF 3" */
  setLabel: string;
  /** The set the Lock Screen's Log button records, e.g. "210 lb × 6"; null when there is nothing to log. */
  target: string | null;
  /** Shown when there is nothing to log, e.g. "Next: Incline Dumbbell Press". */
  next: string | null;
  restStartedAt: number | null;
  restEndsAt: number | null;
};

export type WorkoutActivityAction = "logSet" | "skipRest";

// The workout Live Activity lives in workoutActivity.ios.ts; other platforms and tests have none.

/** Flow mode shows the workout on the Lock Screen; its buttons call onAction. */
export function showWorkoutActivity(_state: WorkoutActivityState, _onAction: (action: WorkoutActivityAction) => void) {}

/** Flow mode closed: the Lock Screen keeps the workout but drops the buttons. */
export function releaseWorkoutActivity() {}

/** No workout is running: the Lock Screen shows nothing. */
export function endWorkoutActivity() {}
