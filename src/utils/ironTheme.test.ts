import { expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
import { darkPalette, lightPalette } from "./theme";
import { iron, ironDarkPalette, ironLightPalette, ironOr, isIron } from "./ironTheme";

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

it("uses orange, never volt, and keeps Iron's text readable", () => {
  for (const palette of [ironDarkPalette, ironLightPalette]) {
    expect(JSON.stringify(palette).toUpperCase()).not.toContain("C8FF2E");
    expect(palette.action).toBe("#FF5B14");
    expect(contrast(palette.onAction, palette.action)).toBeGreaterThanOrEqual(4.5);
    for (const surface of [palette.background, palette.surface]) {
      for (const ink of [palette.ink, palette.muted, palette.accent, palette.danger, palette.success, palette.warning]) {
        expect(contrast(ink, surface), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});
