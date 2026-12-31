import { expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
import { darkPalette, lightPalette } from "./theme";
import { blazeOrange, emberOrange, hybridDarkPalette, hybridLightPalette, hybridType, iron, ironNumberScaleCap, ironOr, isIron } from "./ironTheme";

function luminance(hex: string) {
  const values = hex.slice(1).match(/.{2}/g)!.map((value) => parseInt(value, 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

it("applies on iOS", () => {
  expect(isIron).toBe(true);
  expect(iron({ borderRadius: 6 })).toEqual({ borderRadius: 6 });
  expect(ironOr("iron", "web")).toBe("iron");
});

it("keeps web actions identical to today's ink buttons", () => {
  expect(lightPalette.action).toBe(lightPalette.ink);
  expect(lightPalette.onAction).toBe(lightPalette.surface);
  expect(darkPalette.action).toBe(darkPalette.ink);
  expect(darkPalette.onAction).toBe(darkPalette.surface);
});

it("uses Ember in light mode and Blaze in dark, and keeps the Hybrid's text readable", () => {
  expect(hybridLightPalette.action).toBe(emberOrange);
  expect(hybridDarkPalette.action).toBe(blazeOrange);
  expect(emberOrange).toBe("#C2410C");
  expect(blazeOrange).toBe("#FF7A2E");
  // The light-mode button text flips from Iron's black to white.
  expect(hybridLightPalette.onAction).toBe("#FFFFFF");
  for (const palette of [hybridDarkPalette, hybridLightPalette]) {
    expect(JSON.stringify(palette).toUpperCase()).not.toContain("FF5B14");
    expect(contrast(palette.onAction, palette.action)).toBeGreaterThanOrEqual(4.5);
    for (const surface of [palette.background, palette.surface]) {
      for (const ink of [palette.ink, palette.muted, palette.accent, palette.danger, palette.success, palette.warning]) {
        expect(contrast(ink, surface), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});

it("sets every number in tabular figures and caps the big numerals' Dynamic Type growth", () => {
  for (const token of [hybridType.setValue, hybridType.stepper, hybridType.timer, hybridType.record]) {
    expect(token.fontVariant).toEqual(["tabular-nums"]);
  }
  expect(hybridType.record).toMatchObject({ fontSize: 64, fontWeight: "800", letterSpacing: -2 });
  expect(hybridType.stepper).toMatchObject({ fontSize: 36, fontWeight: "700" });
  expect(hybridType.timer).toMatchObject({ fontSize: 34, fontWeight: "700" });
  expect(ironNumberScaleCap).toBe(1.2);
});

it("writes sentence case everywhere but the small overline", () => {
  for (const [name, token] of Object.entries(hybridType) as Array<[string, import("react-native").TextStyle]>) {
    expect(token.textTransform ?? "none", name).toBe(name === "overline" ? "uppercase" : "none");
    expect("fontFamily" in token, name).toBe(false);
  }
});
