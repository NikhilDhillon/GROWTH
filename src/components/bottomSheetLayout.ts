/** Room kept between the status bar (or notch) and the top of a sheet pushed up by the keyboard. */
export const sheetTopGap = 12;
/** The tallest a sheet gets without the keyboard, as a share of the window. */
export const sheetHeightShare = 0.88;

export type BottomSheetLayoutInput = {
  windowHeight: number;
  topInset: number;
  bottomInset: number;
  /** Points the keyboard covers at the bottom of the window; 0 while it is hidden. */
  keyboardHeight: number;
};

/**
 * Where a bottom sheet sits. While the keyboard is up the sheet rests on top of it and
 * is capped so its header (title and close button) stays below the status bar; the
 * sheet's own list shrinks and scrolls instead of the sheet running off the top.
 */
export function bottomSheetLayout({ windowHeight, topInset, bottomInset, keyboardHeight }: BottomSheetLayoutInput) {
  const keyboard = Math.max(0, Math.round(keyboardHeight));
  const keyboardOpen = keyboard > 0;
  const roomAboveKeyboard = windowHeight - keyboard - topInset - sheetTopGap;
  return {
    keyboardOpen,
    /** Padding under the sheet so it rests on the keyboard. */
    lift: keyboard,
    maxHeight: Math.max(0, Math.floor(Math.min(windowHeight * sheetHeightShare, roomAboveKeyboard))),
    /** The home indicator is hidden behind the keyboard, so the sheet only needs a little room. */
    paddingBottom: keyboardOpen ? 8 : Math.max(bottomInset, 12)
  };
}
