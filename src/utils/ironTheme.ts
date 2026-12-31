import { Platform } from "react-native";
import type { TextStyle } from "react-native";

import { darkPalette, lightPalette, ThemePalette } from "@/utils/theme";

/**
 * The phone apps' own look: the Hybrid redesign, Ember in light mode and Blaze in dark.
 * Warm paper or charcoal, grouped inset cards, SF Pro (system) type in sentence case and one
 * orange accent. Everything here applies only on iOS and Android: the web app keeps the
 * palettes in theme.ts untouched. The stored look value stays "iron" so no migration is needed;
 * the isIron / iron() / ironOr() plumbing means "the phone look".
 */
function detectPhone() {
  try {
    return Platform.OS === "ios" || Platform.OS === "android";
  } catch {
    // Unit tests mock react-native without Platform.
    return false;
  }
}

/** The phone apps' two looks: Hybrid (stored as "iron"), or Classic (the look the website keeps). */
export type AppLook = "iron" | "classic";
const appLookKey = "growth.app-look";

function storedAppLook(): AppLook | null {
  try {
    const value = globalThis.localStorage?.getItem(appLookKey);
    return value === "iron" || value === "classic" ? value : null;
  } catch {
    return null;
  }
}

/** iOS or Android, whichever look is chosen. */
export const isPhone = detectPhone();

/**
 * Read once at launch: styles are built when their modules load, so a new choice
 * applies after the app reloads. Phones default to Hybrid; the website is always Classic.
 */
export const appLook: AppLook = isPhone ? storedAppLook() ?? "iron" : "classic";

export const isIron = appLook === "iron";

/** Saves the phone's look for the next launch. */
export function saveAppLook(look: AppLook) {
  globalThis.localStorage.setItem(appLookKey, look);
}

/** A phone-only style fragment: empty on web, so spreading it changes nothing there. */
export function iron<T extends object>(style: T): Partial<T> {
  return isIron ? style : {};
}

/** Picks the Hybrid value on iOS and Android and the existing value on web. */
export function ironOr<T>(ironValue: T, otherValue: T): T {
  return isIron ? ironValue : otherValue;
}

/** Ember: the light-mode accent. 4.60:1 on the background, so never lighten it or darken the paper. */
export const emberOrange = "#C2410C";
/** Blaze: the dark-mode accent, and the Lock Screen's in both modes. */
export const blazeOrange = "#FF7A2E";

export const hybridLightPalette: ThemePalette = {
  ...lightPalette,
  background: "#F4F1EC",
  surface: "#FFFFFF",
  surfaceAlt: "#ECE6DD",
  ink: "#1A1714",
  muted: "#6D665E",
  tertiary: "#958D84",
  border: "#DDD6CC",
  accent: emberOrange,
  accentSoft: "#FBE6DA",
  action: emberOrange,
  onAction: "#FFFFFF",
  success: "#177245",
  warning: "#925500",
  danger: "#C4213A",
  overlay: "rgba(0, 0, 0, 0.4)",
  // Solid: without a blur behind it, a see-through bar mixed its labels with the page's.
  tabBar: "#FFFFFF"
};

export const hybridDarkPalette: ThemePalette = {
  ...darkPalette,
  background: "#0A0A0A",
  surface: "#1A1A1A",
  surfaceAlt: "#262626",
  ink: "#F5F5F5",
  muted: "#A3A3A3",
  tertiary: "#7A7A7A",
  border: "#333333",
  accent: blazeOrange,
  accentSoft: "#3A2113",
  action: blazeOrange,
  onAction: "#1F0D00",
  success: "#7BCF9A",
  warning: "#F6C66E",
  danger: "#FF4D5E",
  overlay: "rgba(0, 0, 0, 0.64)",
  tabBar: "#1F1F1F"
};

const tabular: TextStyle["fontVariant"] = ["tabular-nums"];

/**
 * The Hybrid's system type scale (SF Pro on iOS, Roboto on Android): sentence case everywhere,
 * uppercase only in the small overline. Every token resets textTransform, so it can override a
 * web base style that capitalises.
 */
export const hybridType = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: "700", textTransform: "none" },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: "700", textTransform: "none", fontVariant: tabular },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: "700", textTransform: "none" },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: "600", letterSpacing: 0, textTransform: "none" },
  body: { fontSize: 17, lineHeight: 22, fontWeight: "400", textTransform: "none" },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: "400", textTransform: "none" },
  /** Short emphasised labels: a stat's name, a chip, a column head. */
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600", letterSpacing: 0, textTransform: "none" },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: "400", textTransform: "none" },
  overline: { fontSize: 12, lineHeight: 16, fontWeight: "600", letterSpacing: 0.4, textTransform: "uppercase" },
  setValue: { fontSize: 19, lineHeight: 24, fontWeight: "600", fontVariant: tabular, textTransform: "none" },
  stepper: { fontSize: 36, lineHeight: 42, fontWeight: "700", letterSpacing: -0.5, fontVariant: tabular },
  timer: { fontSize: 34, lineHeight: 40, fontWeight: "700", fontVariant: tabular },
  record: { fontSize: 64, lineHeight: 64, fontWeight: "800", letterSpacing: -2, fontVariant: tabular }
} satisfies Record<string, TextStyle>;

/** Big numerals (stepper, timer, record) stop growing past this Dynamic Type scale; body text scales freely. */
export const ironNumberScaleCap = 1.2;

export const hybridMetrics = {
  /** Screen side margin. */
  margin: 16,
  /** The logger's title block sits a little further in. */
  loggerMargin: 20,
  /** Grouped-list cards, and most other rounded things. */
  radius: 14,
  /** Chips are 32 pt pills. */
  chip: 32,
  chipRadius: 16,
  /** Stepper wells and the buttons inside them. */
  wellRadius: 22,
  wellButtonRadius: 18,
  wellButton: 64,
  /** The main button: 50 pt in pages, 64 pt in the logger's console. */
  button: 50,
  heroButton: 64,
  /** Minimum row height and touch target. */
  row: 44,
  separator: 0.5,
  separatorInset: 16
} as const;

/** System weights by name, for one-off numerals that sit outside the scale above. */
export const hybridWeight = {
  heavy: { fontWeight: "800" },
  bold: { fontWeight: "700" },
  demi: { fontWeight: "600" },
  medium: { fontWeight: "500" }
} satisfies Record<string, TextStyle>;
