import { routeTitles, type AppRouteName, type SettingsSection } from "@/navigation/appNavigation";

/** The phone apps name some pages differently from the website; every other page keeps its title. */
const phoneTitles: Partial<Record<AppRouteName, string>> = {
  Home: "Today", Logs: "History", Social: "Friends", Record: "Log", Settings: "Profile", Log: "Log an exercise", BodyCheckIn: "Check-in",
  WorkoutSummary: "Workout", GuidedWorkoutSettings: "Targets and progression"
};

const progressTitles: Record<string, string> = { strength: "All lifts", body: "Tape and body map", bulk: "Strength and bodyweight", nutrition: "Nutrition trends" };

/** What the page header says. A Progress page is named after what it shows: the lift, or its section. */
export function phoneTitle(route: AppRouteName, params: object | undefined, exerciseName: (id: number) => string | undefined): string {
  const given = (params ?? {}) as { tab?: string; exerciseId?: number; section?: string };
  if (route === "ProgressDetail") {
    const tab = given.tab ?? "strength";
    if (tab === "strength" && given.exerciseId !== undefined) return exerciseName(given.exerciseId) ?? "Lift";
    return progressTitles[tab] ?? routeTitles.ProgressDetail;
  }
  if (route === "SettingsDetail") return settingsTitles[given.section as SettingsSection] ?? "Profile";
  return phoneTitles[route] ?? routeTitles[route];
}

export const settingsTitles: Record<SettingsSection, string> = {
  training: "Rest timer", units: "Units", nutrition: "Nutrition", scoring: "How scores work", data: "Import a backup", appearance: "Appearance"
};
