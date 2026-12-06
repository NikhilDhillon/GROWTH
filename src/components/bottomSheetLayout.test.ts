import { describe, expect, it } from "vitest";

import { bottomSheetLayout, sheetHeightShare, sheetTopGap } from "@/components/bottomSheetLayout";

/** Points, safe-area insets and the tallest system keyboard (letters with the suggestion bar) of each phone. */
const devices = {
  "iPhone SE (3rd gen)": { height: 667, insets: { top: 20, bottom: 0 }, keyboard: 260 },
  "iPhone 13 mini": { height: 812, insets: { top: 50, bottom: 34 }, keyboard: 336 },
  "iPhone 15 Pro": { height: 852, insets: { top: 59, bottom: 34 }, keyboard: 336 },
  "iPhone 15 Pro Max": { height: 932, insets: { top: 59, bottom: 34 }, keyboard: 346 }
} as const;

/** A number pad with the Done bar above it is 44 points taller than the keyboard alone. */
const doneBar = 44;
/** Handle, its margin and the title row: what has to stay visible above the sheet's list. */
const sheetHeader = 5 + 4 + 52 + 8;

describe("bottom sheets with the keyboard up", () => {
  for (const [name, device] of Object.entries(devices)) {
    for (const keyboardHeight of [device.keyboard, device.keyboard + doneBar]) {
      it(`${name}, ${keyboardHeight}pt keyboard: the header stays below the status bar and the list keeps room`, () => {
        const layout = bottomSheetLayout({ windowHeight: device.height, topInset: device.insets.top, bottomInset: device.insets.bottom, keyboardHeight });
        expect(layout.keyboardOpen).toBe(true);
        expect(layout.lift).toBe(keyboardHeight);
        // The tallest the sheet can be still starts below the notch, so "Skip … / Do it later" is never cut off.
        const sheetTop = device.height - layout.lift - layout.maxHeight;
        expect(sheetTop).toBeGreaterThanOrEqual(device.insets.top + sheetTopGap);
        // At least three rows of results (about 48pt each) remain between the header and the keyboard.
        expect(layout.maxHeight - sheetHeader - layout.paddingBottom).toBeGreaterThanOrEqual(3 * 48);
      });
    }

    it(`${name}, no keyboard: the sheet keeps its usual height and clears the home indicator`, () => {
      const layout = bottomSheetLayout({ windowHeight: device.height, topInset: device.insets.top, bottomInset: device.insets.bottom, keyboardHeight: 0 });
      expect(layout).toEqual({ keyboardOpen: false, lift: 0, maxHeight: Math.floor(device.height * sheetHeightShare), paddingBottom: Math.max(device.insets.bottom, 12) });
    });
  }

  it("the screenshot that started this: Exercises sheet on an iPhone 15 Pro with search focused", () => {
    const layout = bottomSheetLayout({ windowHeight: 852, topInset: 59, bottomInset: 34, keyboardHeight: 336 });
    // Before, the sheet's list alone was 72% of the window (613pt) on top of a 336pt keyboard, so it ran past the top.
    expect(layout.maxHeight).toBe(852 - 336 - 59 - sheetTopGap);
    expect(layout.maxHeight).toBeLessThan(852 * 0.72);
  });

  it("never reports a negative height, even for a keyboard taller than the window", () => {
    expect(bottomSheetLayout({ windowHeight: 400, topInset: 20, bottomInset: 0, keyboardHeight: 500 }).maxHeight).toBe(0);
    expect(bottomSheetLayout({ windowHeight: 400, topInset: 20, bottomInset: 0, keyboardHeight: -10 }).keyboardOpen).toBe(false);
  });
});
