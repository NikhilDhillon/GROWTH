import { Platform } from "react-native";
import type { TextStyle, ViewStyle } from "react-native";

import { darkPalette, lightPalette, ThemePalette } from "@/utils/theme";

/**
 * "Iron": the phone apps' own look. A near-black field, condensed uppercase numbers,
 * hairlines instead of cards, and one orange accent. Everything here applies only
 * on iOS and Android: the web app keeps the palettes in theme.ts untouched.
 */
function detectPhone() {
  try {
    return Platform.OS === "ios" || Platform.OS === "android";
  } catch {
    // Unit tests mock react-native without Platform.
    return false;
  }
}

/** The phone apps' two looks: Iron, or Classic (the look the website keeps). */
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
 * applies after the app reloads. Phones default to Iron; the website is always Classic.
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

/** Picks the Iron value on iOS and Android and the existing value on web. */
export function ironOr<T>(ironValue: T, otherValue: T): T {
  return isIron ? ironValue : otherValue;
}

export const ironOrange = "#FF5B14";

export const ironDarkPalette: ThemePalette = {
  ...darkPalette,
  background: "#0B0B0C",
  surface: "#151517",
  surfaceAlt: "#232326",
  ink: "#F4F4F5",
  muted: "#A0A0A8",
  border: "#2A2A2E",
  accent: ironOrange,
  accentSoft: "#2A1609",
  action: ironOrange,
  onAction: "#0B0B0C",
  success: "#7BCF9A",
  warning: "#F6C66E",
  danger: "#FF4D5E",
  overlay: "rgba(0, 0, 0, 0.64)"
};

export const ironLightPalette: ThemePalette = {
  ...lightPalette,
  background: "#F3F3EF",
  surface: "#FFFFFF",
  surfaceAlt: "#E6E6E0",
  ink: "#0B0B0C",
  muted: "#55555B",
  border: "#D6D6CF",
  // Orange text on white is too faint, so light mode writes accents in burnt orange
  // and keeps the bright orange for fills with black text on them.
  accent: "#A83700",
  accentSoft: "#FFE7DA",
  action: ironOrange,
  onAction: "#0B0B0C",
  success: "#177245",
  warning: "#925500",
  danger: "#C4213A",
  overlay: "rgba(0, 0, 0, 0.4)"
};

const isAndroid = (() => {
  try {
    return Platform.OS === "android";
  } catch {
    return false;
  }
})();

/**
 * Iron's condensed faces. iOS ships Avenir Next Condensed, named per weight, so its styles must
 * never set fontWeight (that swaps the face back to the system font). Android ships Roboto
 * Condensed as "sans-serif-condensed", which takes its weight from fontWeight instead.
 */
export const ironFont = isAndroid
  ? {
      heavy: { fontFamily: "sans-serif-condensed", fontWeight: "700" },
      bold: { fontFamily: "sans-serif-condensed", fontWeight: "700" },
      demi: { fontFamily: "sans-serif-condensed", fontWeight: "700" },
      medium: { fontFamily: "sans-serif-condensed", fontWeight: "400" }
    } satisfies Record<string, TextStyle>
  : {
      heavy: { fontFamily: "AvenirNextCondensed-Heavy", fontWeight: undefined },
      bold: { fontFamily: "AvenirNextCondensed-Bold", fontWeight: undefined },
      demi: { fontFamily: "AvenirNextCondensed-DemiBold", fontWeight: undefined },
      medium: { fontFamily: "AvenirNextCondensed-Medium", fontWeight: undefined }
    } satisfies Record<string, TextStyle>;

const tabular: TextStyle["fontVariant"] = ["tabular-nums"];

/** Type tokens. Condensed caps only for short labels and numbers; anything longer stays in SF Pro. */
export const ironType = {
  hero: { ...ironFont.heavy, fontSize: 112, lineHeight: 112, fontVariant: tabular },
  record: { ...ironFont.heavy, fontSize: 96, lineHeight: 96, fontVariant: tabular },
  title: { ...ironFont.heavy, fontSize: 40, lineHeight: 42, letterSpacing: 0.5, textTransform: "uppercase" },
  number: { ...ironFont.bold, fontSize: 40, lineHeight: 42, fontVariant: tabular },
  button: { ...ironFont.heavy, fontSize: 22, lineHeight: 24, letterSpacing: 1.5, textTransform: "uppercase" },
  rowValue: { ...ironFont.demi, fontSize: 20, lineHeight: 24, fontVariant: tabular },
  label: { ...ironFont.bold, fontSize: 13, lineHeight: 16, letterSpacing: 1.5, textTransform: "uppercase" },
  body: { fontSize: 16, lineHeight: 22, fontWeight: "500" },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: "400" }
} satisfies Record<string, TextStyle>;

/** Big numerals stop growing past this Dynamic Type scale; body text scales freely. */
export const ironNumberScaleCap = 1.2;

export const ironMetrics = {
  /** Iron's screen side margin (spacing.lg is 16 elsewhere). */
  margin: 20,
  radius: 6,
  chipRadius: 4,
  button: 60,
  heroButton: 68
} as const;

/** A 1px hairline along the bottom, Iron's main separator. */
export function ironHairline(color: string, side: "top" | "bottom" = "bottom"): ViewStyle {
  return side === "top" ? { borderTopWidth: 1, borderTopColor: color } : { borderBottomWidth: 1, borderBottomColor: color };
}
