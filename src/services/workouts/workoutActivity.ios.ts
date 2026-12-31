import RestTimer from "../../../modules/rest-timer";
import type { WorkoutActivityAction, WorkoutActivityState } from "./workoutActivity";

export type { WorkoutActivityAction, WorkoutActivityState } from "./workoutActivity";

let latest: WorkoutActivityState | null = null;
let handler: ((action: WorkoutActivityAction) => void) | null = null;
let subscription: { remove(): void } | null = null;
let sentKey = "";
/** Taps already handled. iOS offers a tap again until it is acknowledged, and a set is only logged once. */
const handled = new Set<string>();

function listen() {
  if (subscription || !RestTimer?.addListener) return;
  subscription = RestTimer.addListener("onWorkoutAction", ({ action, id }) => {
    if (handled.has(id)) return;
    // Still starting up, or no set ready to log: leave the tap unanswered and iOS offers it again.
    if (!handler || (action === "logSet" && !latest?.target)) return;
    handled.add(id);
    try {
      handler(action);
    } finally {
      // The tap's work ends once acknowledged: wait for React to show the logged set, so the
      // Live Activity is updated before the app goes back to sleep.
      setTimeout(() => RestTimer?.acknowledgeWorkoutAction?.(id), 300);
    }
  });
}

function send(state: WorkoutActivityState, canLog: boolean) {
  const payload = { ...state, canLog };
  const key = JSON.stringify(payload);
  if (key === sentKey) return;
  sentKey = key;
  RestTimer?.updateWorkoutActivity?.(payload);
}

/** Flow mode shows the workout on the Lock Screen and Dynamic Island; its Log and Skip buttons call onAction. */
export function showWorkoutActivity(state: WorkoutActivityState, onAction: (action: WorkoutActivityAction) => void) {
  listen();
  latest = state;
  handler = onAction;
  send(state, true);
}

/** Flow mode closed: the Lock Screen keeps the workout and its rest but drops the buttons. */
export function releaseWorkoutActivity() {
  handler = null;
  if (latest) send(latest, false);
}

/** No workout is running: the Lock Screen shows nothing. */
export function endWorkoutActivity() {
  latest = null;
  handler = null;
  sentKey = "";
  RestTimer?.endWorkoutActivity?.();
}
