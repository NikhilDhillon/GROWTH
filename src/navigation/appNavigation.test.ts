import { describe, expect, it } from "vitest";
import { CommonActions, StackRouter } from "@react-navigation/routers";
import { navigationSection, normalizeNavigationPath, parseNavigationPath, routesWithoutOtherWorkouts, routesWithoutReorder, serializeNavigationState, withoutReorder, workoutRoute } from "./appNavigation";

const focused = (path: string) => parseNavigationPath(path)?.routes.at(-1);

describe("shareable navigation", () => {
  it.each([
    ["/Log", "Log"], ["/workout", "Log"], ["/ActiveWorkout", "ActiveWorkout"],
    ["/BodyCheckIn?checkInId=7", "BodyCheckIn"], ["/Logs", "Logs"],
    ["/GuidedWorkoutSettings", "GuidedWorkoutSettings"]
  ])("keeps the existing %s destination", (path, name) => expect(focused(path)?.name).toBe(name));

  it.each([["/Analytics", "strength"], ["/BodyMeasurements", "body"], ["/BulkAnalytics", "bulk"]])("keeps specialist report %s", (path, tab) => {
    expect(focused(path)).toMatchObject({ name: "Progress", params: { tab } });
  });

  it("round-trips report context including explicit equipment comparison", () => {
    const path = "/progress?tab=strength&exerciseId=14&range=90d&comparisonKey=machine%3Apulldown%2Fgym%20A";
    const state = parseNavigationPath(path)!;
    expect(state.routes.at(-1)?.params).toEqual({ tab: "strength", exerciseId: 14, range: "90d", comparisonKey: "machine:pulldown/gym A" });
    expect(parseNavigationPath(serializeNavigationState(state))?.routes.at(-1)?.params).toEqual(state.routes.at(-1)?.params);
  });

  it("round-trips Comparison scope and strips invalid muscle input", () => {
    const state = parseNavigationPath("/progress?tab=bulk&scopeKind=muscle&muscleGroup=Legs")!;
    expect(parseNavigationPath(serializeNavigationState(state))?.routes.at(-1)?.params).toEqual({ tab: "bulk", scopeKind: "muscle", muscleGroup: "Legs" });
    expect(focused("/progress?tab=bulk&scopeKind=invalid&muscleGroup=unknown")?.params).toEqual({ tab: "bulk" });
  });

  it("puts Home behind direct links so in-app back has a valid destination", () => {
    expect(parseNavigationPath("/record/body?checkInId=42")?.routes.map((route) => route.name)).toEqual(["Home", "BodyCheckIn"]);
  });

  it("does not turn a malformed body edit identity into a new check-in", () => {
    expect(focused("/record/body?checkInId=invalid")?.params).toEqual({ checkInId: -1 });
  });

  it("carries only a saved workout identity in summaries, including old in-memory callers", () => {
    const path = serializeNavigationState({ routes: [{ name: "WorkoutSummary", params: {
      workout: { workoutId: "saved/id", sets: [{ weight: 200 }] }, finishedAt: "2026-01-01", access_token: "secret"
    } }] });
    expect(path).toBe("/workouts/saved%2Fid");
    expect(focused(path)?.params).toEqual({ workoutId: "saved/id" });
    expect(focused("/workout-summary")?.name).toBe("WorkoutSummary");
    expect((focused("/workout-summary")?.params as { workoutId?: string })?.workoutId).toBeUndefined();
  });

  it("strips incidental query copies and credentials before remembering incoming paths", () => {
    expect(normalizeNavigationPath("/workouts/abc?workout=%7B%7D&finishedAt=tomorrow&access_token=secret")).toBe("/workouts/abc");
    expect(normalizeNavigationPath("/record/body?checkInId=7&invite=secret#access_token=secret")).toBe("/record/body?checkInId=7");
    expect(focused("/progress?tab=strength&sets=%5B1%5D&code=secret")?.params).toEqual({ tab: "strength" });
  });

  it("keeps forms as one route instance when returning through primary navigation", () => {
    const router = StackRouter({ initialRouteName: "Home" });
    const options = { routeNames: ["Home", "Record", "Log", "Progress"], routeParamList: {}, routeGetIdList: { Home: () => "Home", Record: () => "Record", Log: () => "Log", Progress: () => "Progress" } };
    let state = router.getInitialState(options);
    const dispatch = (action: Parameters<typeof router.getStateForAction>[1]) => {
      const next = router.getStateForAction(state, action, options);
      if (!next || next.stale !== false) throw new Error("Expected a complete navigation state");
      state = next;
    };
    dispatch(CommonActions.navigate("Log"));
    const formKey = state.routes.at(-1)!.key;
    dispatch(CommonActions.navigate("Progress"));
    dispatch(CommonActions.navigate("Log"));
    expect(state.routes.filter((route) => route.name === "Log")).toHaveLength(1);
    expect(state.routes.at(-1)?.key).toBe(formKey);
    dispatch(CommonActions.goBack());
    expect(state.routes.at(-1)?.name).toBe("Progress");
  });

  it("uses section aliases only for highlighting, while auxiliary routes retain their identity", () => {
    expect(navigationSection("BodyCheckIn")).toBe("Record");
    expect(navigationSection("ActiveWorkout")).toBe("Record");
    expect(navigationSection("WorkoutSummary")).toBe("Logs");
    expect(navigationSection("Bodyweight")).toBe("Progress");
    expect(navigationSection("Exercises")).toBe("More");
  });
});

describe("flow mode route", () => {
  it("opens the active workout full screen in flow mode, and the guided page otherwise", () => {
    expect(workoutRoute(true)).toBe("FlowWorkout");
    expect(workoutRoute(false)).toBe("ActiveWorkout");
    // Phones have one logger, on the full-screen route, whatever the flow setting.
    expect(workoutRoute(false, true)).toBe("FlowWorkout");
    expect(workoutRoute(true, true)).toBe("FlowWorkout");
    expect(focused("/record/flow")?.name).toBe("FlowWorkout");
    expect(navigationSection("FlowWorkout")).toBe("Record");
  });
});

describe("workout pages in the stack", () => {
  const names = ["Home", "Record", "Progress", "ActiveWorkout", "FlowWorkout"];
  const router = StackRouter({ initialRouteName: "Home" });
  const options = { routeNames: names, routeParamList: {}, routeGetIdList: Object.fromEntries(names.map((name) => [name, () => name])) };
  let state = router.getInitialState(options);
  let made = 0;
  const step = (action: Parameters<typeof router.getStateForAction>[1]) => {
    const next = router.getStateForAction(state, action, options);
    if (!next || next.stale !== false) throw new Error("Expected a complete navigation state");
    state = next;
  };
  const open = (to: "Home" | "Record" | "Progress" | "ActiveWorkout" | "FlowWorkout") => {
    const routes = routesWithoutOtherWorkouts(state.routes, to, `${to}-${made++}`);
    step(CommonActions.reset({ ...state, routes, index: routes.length - 1 }));
  };
  const stack = () => state.routes.map((route) => route.name);

  it("unmounts flow mode when you leave it, and never keeps both workout pages", () => {
    state = router.getInitialState(options);
    step(CommonActions.navigate("Record"));
    open("FlowWorkout");
    expect(stack()).toEqual(["Home", "Record", "FlowWorkout"]);
    open("Home");
    expect(stack()).toEqual(["Record", "Home"]);
    step(CommonActions.navigate("Progress"));
    open("FlowWorkout");
    open("ActiveWorkout");
    expect(stack()).toEqual(["Record", "Home", "Progress", "ActiveWorkout"]);
    open("FlowWorkout");
    expect(stack()).toEqual(["Record", "Home", "Progress", "FlowWorkout"]);
  });

  it("keeps an existing screen's identity when it moves to the top", () => {
    state = router.getInitialState(options);
    const homeKey = state.routes[0].key;
    open("FlowWorkout");
    open("Home");
    expect(state.routes).toHaveLength(1);
    expect(state.routes[0].key).toBe(homeKey);
  });
});

describe("the iPhone stack never moves a screen it already holds", () => {
  const names = ["Home", "Record", "Progress", "Logs", "Social", "FlowWorkout"];
  const original = StackRouter({ initialRouteName: "Home" });
  const router = { ...original, ...withoutReorder(original) };
  const options = { routeNames: names, routeParamList: {}, routeGetIdList: Object.fromEntries(names.map((name) => [name, () => name])) };
  let state = router.getInitialState(options);
  let made = 0;
  const step = (action: Parameters<typeof router.getStateForAction>[1]) => {
    const next = router.getStateForAction(state, action, options as never) as typeof state | null;
    if (!next) throw new Error("Expected a navigation state");
    state = next;
  };
  const tab = (name: string) => step(CommonActions.navigate(name));
  const open = (to: "Home" | "FlowWorkout") => {
    const routes = routesWithoutOtherWorkouts(state.routes, to, `${to}-${made++}`);
    step(CommonActions.reset({ ...state, routes, index: routes.length - 1 }));
  };
  const stack = () => state.routes.map((route) => route.name);

  it("goes back to a tab already open instead of moving it to the top", () => {
    state = router.getInitialState(options);
    const homeKey = state.routes[0].key;
    tab("Progress");
    tab("Logs");
    expect(stack()).toEqual(["Home", "Progress", "Logs"]);
    tab("Progress");
    expect(stack()).toEqual(["Home", "Progress"]);
    tab("Home");
    expect(stack()).toEqual(["Home"]);
    expect(state.routes[0].key).toBe(homeKey);
    expect(state.index).toBe(0);
  });

  it("keeps a revisited tab's new params", () => {
    state = router.getInitialState(options);
    tab("Progress");
    tab("Logs");
    step(CommonActions.navigate("Progress", { exerciseId: 4 }));
    expect(stack()).toEqual(["Home", "Progress"]);
    expect(state.routes[1].params).toEqual({ exerciseId: 4 });
  });

  it("leaves flow mode for Home by closing it, not by moving Home above it", () => {
    state = router.getInitialState(options);
    tab("Record");
    open("FlowWorkout");
    open("Home");
    expect(stack()).toEqual(["Home"]);
  });

  it("still opens new screens on top", () => {
    state = router.getInitialState(options);
    tab("Social");
    tab("Logs");
    expect(stack()).toEqual(["Home", "Social", "Logs"]);
  });
});

describe("routesWithoutReorder", () => {
  const r = (...keys: string[]) => keys.map((key) => ({ key }));
  it("passes through pushes, pops and removals", () => {
    expect(routesWithoutReorder(r("a", "b"), r("a", "b", "c"))).toEqual(r("a", "b", "c"));
    expect(routesWithoutReorder(r("a", "b", "c"), r("a"))).toEqual(r("a"));
    expect(routesWithoutReorder(r("a", "b", "c"), r("a", "c"))).toEqual(r("a", "c"));
    expect(routesWithoutReorder(r("a", "b"), r("a", "x"))).toEqual(r("a", "x"));
  });
  it("turns a move to the top into going back to it", () => {
    expect(routesWithoutReorder(r("a", "b", "c"), r("a", "c", "b"))).toEqual(r("a", "b"));
    expect(routesWithoutReorder(r("a", "b", "c"), r("b", "c", "a"))).toEqual(r("a"));
  });
});

describe("nutrition navigation", () => {
  it("opens the daily log under Record, with Home behind it", () => {
    expect(parseNavigationPath("/record/nutrition")?.routes.map((route) => route.name)).toEqual(["Home", "Nutrition"]);
    expect(focused("/nutrition")?.name).toBe("Nutrition");
    expect(navigationSection("Nutrition")).toBe("Record");
  });

  it("keeps only a valid date in the link; the Add food intent and anything private never reach a URL", () => {
    expect(focused("/record/nutrition?date=2026-12-18&add=food&name=Lunch&kcal=640")?.params).toEqual({ date: "2026-12-18" });
    expect(focused("/record/nutrition?date=2026-02-30")?.params).toBeUndefined();
    const path = serializeNavigationState({ routes: [{ name: "Nutrition", params: { date: "2026-12-18", add: "food", note: "private" } }], index: 0 } as never);
    expect(path).toBe("/record/nutrition?date=2026-12-18");
  });

  it("supports the Lifts nutrition tab and keeps legacy report links", () => {
    expect(focused("/progress?tab=nutrition")).toMatchObject({ name: "Progress", params: { tab: "nutrition" } });
    expect(normalizeNavigationPath("/progress?tab=nutrition&goal=2600")).toBe("/progress?tab=nutrition");
    expect(focused("/Analytics")).toMatchObject({ name: "Progress", params: { tab: "strength" } });
  });
});
