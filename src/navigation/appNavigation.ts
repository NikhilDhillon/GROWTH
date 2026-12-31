import { getPathFromState, getStateFromPath } from "@react-navigation/core";
import type { LinkingOptions } from "@react-navigation/native";
import { isCalendarDate } from "@/domain/calendar";
import type { ActiveWorkout, MuscleGroup } from "@/types";

export type RootStackParamList = {
  Home: undefined;
  /** logged names an exercise just saved from Record's quick capture, for confirmation. */
  Record: { logged?: string } | undefined;
  /** exerciseId opens the quick log on that exercise with its last sets filled in. */
  Log: { exerciseId?: number } | undefined;
  Exercises: undefined;
  Bodyweight: undefined;
  BodyCheckIn: { checkInId?: number } | undefined;
  /** One day of food, water and supplements. add opens Add food in memory; only the date reaches a URL. */
  Nutrition: { date?: string; add?: "food" } | undefined;
  Progress: { tab?: "overview" | "strength" | "body" | "bulk" | "nutrition"; exerciseId?: number; range?: string; comparisonKey?: string; scopeKind?: "overall" | "muscle" | "exercise"; muscleGroup?: MuscleGroup } | undefined;
  /** Phones: a Progress section pushed as its own page (a lift, body, nutrition, the period comparison). */
  ProgressDetail: { tab?: "strength" | "body" | "bulk" | "nutrition"; exerciseId?: number; range?: string; comparisonKey?: string; scopeKind?: "overall" | "muscle" | "exercise"; muscleGroup?: MuscleGroup } | undefined;
  /** Phones: every new best, by date, by lift and as rep maxes. */
  Records: undefined;
  Social: undefined;
  Logs: undefined;
  Settings: undefined;
  /** Phones: one group of Profile settings on its own page. */
  SettingsDetail: { section?: string } | undefined;
  GuidedWorkoutSettings: undefined;
  ActiveWorkout: undefined;
  /** Flow mode: the active workout as a full-screen flow without app navigation. */
  FlowWorkout: undefined;
  // Old in-memory callers may resolve a saved identity, never render this copy.
  // complete: opened by Finish on a phone, so it shows as the completion sheet with Done.
  WorkoutSummary: { workoutId?: string; workout?: ActiveWorkout; finishedAt?: string; complete?: boolean } | undefined;
};

export type AppRouteName = keyof RootStackParamList;
export type PrimaryRouteName = "Home" | "Record" | "Progress" | "Logs";
export type NavigationSection = PrimaryRouteName | "More";

export const routeTitles: Record<AppRouteName, string> = {
  Home: "Home", Record: "Record", Log: "Quick workout", Exercises: "Exercises", Bodyweight: "Bodyweight",
  BodyCheckIn: "Body check-in", Nutrition: "Nutrition", Progress: "Progress", ProgressDetail: "Progress", Records: "Records", Social: "Social", Logs: "History", Settings: "Settings", SettingsDetail: "Settings",
  GuidedWorkoutSettings: "Guided preferences", ActiveWorkout: "Guided workout", FlowWorkout: "Flow", WorkoutSummary: "Workout details"
};

/**
 * Where the active workout opens: the full-screen flow in flow mode, otherwise the guided page.
 * Phones always open the one Hybrid logger, which lives on the full-screen FlowWorkout route.
 */
export function workoutRoute(flowMode: boolean, phone = false): "FlowWorkout" | "ActiveWorkout" {
  return phone || flowMode ? "FlowWorkout" : "ActiveWorkout";
}

/** The two pages of the active workout. Only one is kept in the stack at a time. */
const workoutRoutes = ["ActiveWorkout", "FlowWorkout"] as const;

type StackRoutes = { key: string; name: string; params?: object }[];

/**
 * The stack after opening `to` while dropping every workout page that is not `to`.
 * A route already in the stack moves to the top and keeps its state; otherwise a new one is added.
 *
 * Plain navigation keeps every visited screen mounted, so leaving flow mode left the flow
 * screen running underneath (its clock, auto-save and rest effects included), and opening the
 * full view beside it mounted a second copy of the workout. On the iPhone that made every later
 * tab switch heavier until the app stopped responding.
 */
export function routesWithoutOtherWorkouts(routes: StackRoutes, to: AppRouteName, newKey: string): StackRoutes {
  const kept = routes.filter((route) => route.name !== to && !(workoutRoutes as readonly string[]).includes(route.name));
  const existing = routes.findLast((route) => route.name === to);
  return [...kept, existing ?? { key: newKey, name: to }];
}

/**
 * The stack `next` with no screen moved past another. If a screen that was already open lower down
 * comes to the top (a tab visited before, every route having a fixed id), it is reached by going
 * back to it instead: the screens that were above it close. New screens still open on top.
 *
 * On the iPhone the native stack cannot move a screen it already holds: after the reorder the
 * screen showed but the one underneath kept receiving every touch, so nothing scrolled or tapped.
 */
export function routesWithoutReorder<Route extends { key: string }>(previous: readonly Route[], next: readonly Route[]): Route[] {
  const top = next.at(-1);
  if (!top) return [...next];
  const order = new Map(previous.map((route, index) => [route.key, index]));
  const shared = next.map((route) => order.get(route.key)).filter((index): index is number => index !== undefined);
  if (shared.every((index, position) => position === 0 || shared[position - 1] < index)) return [...next];
  const topIndex = order.get(top.key);
  if (topIndex === undefined) return [...next];
  const stays = new Set(next.map((route) => route.key));
  return [...previous.slice(0, topIndex).filter((route) => stays.has(route.key)), top];
}

type StackRouterLike<State extends { routes: { key: string }[]; index: number }, Action> = {
  getStateForAction: (state: State, action: Action, options: never) => unknown;
};

/** The iPhone's stack router: the app's usual navigation, with routesWithoutReorder applied to every change. */
export function withoutReorder<State extends { routes: { key: string }[]; index: number }, Action>(original: StackRouterLike<State, Action>) {
  return {
    getStateForAction(state: State, action: Action, options: never) {
      const next = original.getStateForAction(state, action, options) as State | null;
      if (!next || !Array.isArray(next.routes)) return next;
      const routes = routesWithoutReorder(state.routes, next.routes);
      return routes.length === next.routes.length && routes.every((route, index) => route === next.routes[index])
        ? next
        : { ...next, routes, index: routes.length - 1 };
    }
  };
}

export function navigationSection(route: AppRouteName): NavigationSection {
  if (route === "Home") return "Home";
  if (["Record", "Log", "ActiveWorkout", "FlowWorkout", "BodyCheckIn", "Nutrition"].includes(route)) return "Record";
  if (["Progress", "ProgressDetail", "Records", "Bodyweight"].includes(route)) return "Progress";
  if (["Logs", "WorkoutSummary"].includes(route)) return "Logs";
  return "More";
}

/** Profile's sub pages on Hybrid phones, one SettingsDetail screen each. */
export const settingsSections = ["training", "units", "nutrition", "scoring", "data", "appearance"] as const;
export type SettingsSection = typeof settingsSections[number];

const positiveId = (value: string) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : -1;

export const navigationConfig: NonNullable<LinkingOptions<RootStackParamList>["config"]> = {
  initialRouteName: "Home",
  screens: {
    Home: "",
    Record: "record",
    Log: { path: "record/quick", parse: { exerciseId: positiveId } },
    ActiveWorkout: "record/guided",
    FlowWorkout: "record/flow",
    BodyCheckIn: { path: "record/body", parse: { checkInId: positiveId } },
    Nutrition: "record/nutrition",
    Progress: { path: "progress", parse: { exerciseId: positiveId } },
    ProgressDetail: { path: "progress/detail", parse: { exerciseId: positiveId } },
    Records: "progress/records",
    Logs: "history",
    Exercises: "exercises",
    Bodyweight: "bodyweight",
    Social: "social",
    Settings: "settings",
    GuidedWorkoutSettings: "settings/guided",
    SettingsDetail: "settings/detail",
    WorkoutSummary: "workouts/:workoutId?"
  }
};

// Old public paths remain useful. Route names also appeared in shared URLs.
const aliases: Record<string, string> = {
  home: "", record: "record", log: "record/quick", workout: "record/quick", quick: "record/quick",
  activeworkout: "record/guided", "active-workout": "record/guided", "guided-workout": "record/guided",
  bodycheckin: "record/body", "body-check-in": "record/body", logs: "history", history: "history",
  exercises: "exercises", bodyweight: "bodyweight", "body-weight": "bodyweight", social: "social", settings: "settings",
  guidedworkoutsettings: "settings/guided", "guided-workout-settings": "settings/guided", progress: "progress",
  nutrition: "record/nutrition"
};
const reportAliases: Record<string, "strength" | "body" | "bulk"> = {
  analytics: "strength", strength: "strength", bodymeasurements: "body", "body-measurements": "body",
  bulkanalytics: "bulk", "bulk-analytics": "bulk", comparison: "bulk"
};

function safeParams(name: string, params?: Record<string, unknown>) {
  if (!params) return undefined;
  const result: Record<string, string | number> = {};
  if (name === "BodyCheckIn" && params.checkInId !== undefined) result.checkInId = positiveId(String(params.checkInId));
  if (name === "Nutrition" && isCalendarDate(params.date)) result.date = params.date;
  if (name === "SettingsDetail" && (settingsSections as readonly string[]).includes(String(params.section))) result.section = String(params.section);
  if (name === "Progress" || name === "ProgressDetail") {
    if (["overview", "strength", "body", "bulk", "nutrition"].includes(String(params.tab))) result.tab = String(params.tab);
    if (params.exerciseId !== undefined) result.exerciseId = positiveId(String(params.exerciseId));
    if (typeof params.range === "string") result.range = params.range;
    if (typeof params.comparisonKey === "string") result.comparisonKey = params.comparisonKey;
    if (["overall", "muscle", "exercise"].includes(String(params.scopeKind))) result.scopeKind = String(params.scopeKind);
    if (["Chest", "Back", "Shoulders", "Traps", "Biceps", "Triceps", "Legs", "Core", "Forearms"].includes(String(params.muscleGroup))) result.muscleGroup = String(params.muscleGroup);
  }
  if (name === "WorkoutSummary") {
    const id = params.workoutId ?? (params.workout as ActiveWorkout | undefined)?.workoutId;
    if (typeof id === "string" && id.trim()) result.workoutId = id;
  }
  return Object.keys(result).length ? result : undefined;
}

/** Strip incidental/auth/observation payloads before the router remembers a path. */
export function normalizeNavigationPath(path: string): string | undefined {
  let url: URL;
  try { url = new URL(path.startsWith("/") ? path : `/${path}`, "https://growth.local"); } catch { return undefined; }
  const raw = url.pathname.replace(/^\/+|\/+$/g, "");
  let key: string;
  try { key = decodeURIComponent(raw).toLowerCase(); } catch { return undefined; }
  let canonical = aliases[key] ?? (raw === "" ? "" : undefined);
  let name: AppRouteName | undefined;
  let summaryId: string | undefined;
  const reportTab = reportAliases[key];
  if (reportTab) canonical = "progress";
  if (/^(workouts|workout-summary|workoutsummary)(\/|$)/i.test(raw)) {
    const encodedId = raw.slice(raw.indexOf("/") + 1);
    try { summaryId = raw.includes("/") ? decodeURIComponent(encodedId) : url.searchParams.get("workoutId") ?? undefined; } catch { return undefined; }
    canonical = `workouts${summaryId ? `/${encodeURIComponent(summaryId)}` : ""}`;
    name = "WorkoutSummary";
  }
  if (canonical === undefined) {
    // Recognize canonical nested paths without requiring aliases for each.
    if (["record/quick", "record/guided", "record/flow", "record/body", "record/nutrition", "settings/guided", "settings/detail", "progress/detail", "progress/records"].includes(key)) canonical = key;
    else return undefined;
  }
  name ??= canonical === "progress" ? "Progress" : canonical === "progress/detail" ? "ProgressDetail" : canonical === "record/body" ? "BodyCheckIn" : canonical === "record/nutrition" ? "Nutrition" : canonical === "settings/detail" ? "SettingsDetail" : undefined;
  const input = Object.fromEntries(url.searchParams.entries());
  if (reportTab) input.tab = reportTab;
  if (summaryId) input.workoutId = summaryId;
  const params = name ? safeParams(name, input) : undefined;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (name === "WorkoutSummary" && key === "workoutId") continue;
    query.set(key, String(value));
  }
  return `/${canonical}${query.size ? `?${query}` : ""}`;
}

export const parseNavigationPath: typeof getStateFromPath = (path, options) => {
  const normalized = normalizeNavigationPath(path);
  return normalized === undefined ? undefined : getStateFromPath(normalized, options ?? navigationConfig as NonNullable<typeof options>);
};

/** URLs carry identities and report context, never copies of observations. */
export const serializeNavigationState: typeof getPathFromState = (state, options) => {
  function sanitize(value: typeof state): typeof state {
    return { ...value, routes: value.routes.map((route) => ({
      ...route,
      params: safeParams(route.name, route.params as Record<string, unknown> | undefined),
      ...(route.state ? { state: sanitize(route.state) } : {})
    })) } as typeof state;
  }
  return getPathFromState(sanitize(state), options ?? navigationConfig as NonNullable<typeof options>);
};

export const appLinking: LinkingOptions<RootStackParamList> = {
  prefixes: ["growth://"], config: navigationConfig,
  getStateFromPath: parseNavigationPath, getPathFromState: serializeNavigationState
};
