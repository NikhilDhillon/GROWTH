import { requireOptionalNativeModule } from "expo";

/** What the iPhone's workout Live Activity shows. Times are epoch milliseconds. */
export type WorkoutActivityPayload = {
  workoutName: string;
  startedAt: number;
  exercise: string;
  setLabel: string;
  target: string | null;
  next: string | null;
  restStartedAt: number | null;
  restEndsAt: number | null;
  canLog: boolean;
};

export type WorkoutActivityAction = "logSet" | "skipRest";

/**
 * Android: the rest countdown as an ongoing notification the system ticks by itself, and an alert
 * when the rest is over. iPhone: the workout Live Activity on the Lock Screen and Dynamic Island,
 * whose Log set / Skip rest buttons arrive as onWorkoutAction events. Times are epoch milliseconds.
 */
export type RestTimerModule = {
  // Android (only called from restAlerts.android.ts)
  start(endsAt: number, totalSeconds: number, title: string, detail: string, doneTitle: string, doneDetail: string): void;
  stop(): void;
  // iPhone
  isWorkoutActivityAvailable?(): boolean;
  updateWorkoutActivity?(payload: WorkoutActivityPayload): void;
  endWorkoutActivity?(): void;
  acknowledgeWorkoutAction?(id: string): void;
  addListener?(event: "onWorkoutAction", listener: (event: { action: WorkoutActivityAction; id: string }) => void): { remove(): void };
};

export default requireOptionalNativeModule<RestTimerModule>("RestTimer");
