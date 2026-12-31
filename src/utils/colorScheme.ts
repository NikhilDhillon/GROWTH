import { Appearance, Platform } from "react-native";

/** The phone's light/dark choice: follow the system, or keep GROWTH light or dark. */
export type ColorSchemeChoice = "system" | "light" | "dark";
const colorSchemeKey = "growth.color-scheme";

export function storedColorScheme(): ColorSchemeChoice {
  try {
    const value = globalThis.localStorage?.getItem(colorSchemeKey);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

/** Overrides what useColorScheme reports (and native sheets, keyboards and alerts) for the whole app. */
export function applyColorScheme(choice: ColorSchemeChoice) {
  if (Platform.OS === "web") return;
  Appearance.setColorScheme(choice === "system" ? "unspecified" : choice);
}

export function saveColorScheme(choice: ColorSchemeChoice) {
  try {
    globalThis.localStorage?.setItem(colorSchemeKey, choice);
  } catch {
    // Unsaved, the choice still applies until GROWTH closes.
  }
  applyColorScheme(choice);
}
