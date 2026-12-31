import { beforeEach, describe, expect, it, vi } from "vitest";

type Tap = { action: "logSet" | "skipRest"; id: string };
const native = vi.hoisted(() => ({ tap: null as ((event: Tap) => void) | null, acknowledged: [] as string[] }));
vi.mock("../../../modules/rest-timer", () => ({
  default: {
    addListener: (_event: string, listener: (event: Tap) => void) => { native.tap = listener; return { remove() {} }; },
    updateWorkoutActivity: () => {},
    endWorkoutActivity: () => {},
    acknowledgeWorkoutAction: (id: string) => { native.acknowledged.push(id); }
  }
}));

const state = { workoutName: "Legs", startedAt: 1, exercise: "Back Squat", setLabel: "Set 2 of 3", target: "280 lb × 8" as string | null, next: null, restStartedAt: null, restEndsAt: null };

describe("Lock Screen buttons", () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); native.tap = null; native.acknowledged = []; });

  it("logs a tap once, however often iOS offers it", async () => {
    const { showWorkoutActivity } = await import("./workoutActivity.ios");
    const actions: string[] = [];
    showWorkoutActivity(state, (action) => actions.push(action));
    native.tap!({ action: "logSet", id: "a" });
    native.tap!({ action: "logSet", id: "a" });
    vi.advanceTimersByTime(400);
    native.tap!({ action: "logSet", id: "a" });
    native.tap!({ action: "skipRest", id: "b" });
    vi.advanceTimersByTime(400);
    expect(actions).toEqual(["logSet", "skipRest"]);
    expect(native.acknowledged).toEqual(["a", "b"]);
  });

  it("leaves a tap unanswered until there is a set to log", async () => {
    const { releaseWorkoutActivity, showWorkoutActivity } = await import("./workoutActivity.ios");
    const actions: string[] = [];
    showWorkoutActivity({ ...state, target: null }, (action) => actions.push(action));
    native.tap!({ action: "logSet", id: "a" });
    releaseWorkoutActivity();
    native.tap!({ action: "skipRest", id: "b" });
    vi.advanceTimersByTime(400);
    expect(actions).toEqual([]);
    expect(native.acknowledged).toEqual([]);
    showWorkoutActivity(state, (action) => actions.push(action));
    native.tap!({ action: "logSet", id: "a" });
    vi.advanceTimersByTime(400);
    expect(actions).toEqual(["logSet"]);
    expect(native.acknowledged).toEqual(["a"]);
  });
});
