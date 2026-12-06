import { useEffect, useState } from "react";
import { Dimensions, Keyboard, KeyboardEvent, LayoutAnimation, Platform } from "react-native";

const os = () => Platform?.OS;

/**
 * For a ScrollView inside something that already sits above the keyboard, such as a
 * bottom sheet: a tap on anything that is not a control hides the keyboard, and so
 * does dragging the list (on iOS the keyboard follows the finger down).
 */
export const keyboardDismissProps = {
  keyboardShouldPersistTaps: "handled",
  keyboardDismissMode: os() === "ios" ? "interactive" : "on-drag"
} as const;

/**
 * For a full-screen ScrollView: everything in keyboardDismissProps, and on iOS the
 * scroll range grows by the keyboard's height so the content behind it can still be
 * scrolled into view (Android already resizes the window for the keyboard).
 */
export const keyboardScrollProps = {
  ...keyboardDismissProps,
  automaticallyAdjustKeyboardInsets: os() === "ios"
} as const;

/**
 * Points the iOS keyboard covers at the bottom of the window, 0 while it is hidden.
 * Android resizes the window for the keyboard itself, and the web has no keyboard
 * events, so both always report 0.
 */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(() => os() === "ios" && Keyboard.isVisible?.() ? Keyboard.metrics()?.height ?? 0 : 0);
  useEffect(() => {
    if (os() !== "ios") return;
    const animate = (event: KeyboardEvent) => {
      if (event.duration) LayoutAnimation.configureNext({ duration: event.duration, update: { duration: event.duration, type: LayoutAnimation.Types.keyboard } });
    };
    const change = Keyboard.addListener("keyboardWillChangeFrame", (event) => {
      animate(event);
      setHeight(Math.max(0, Math.round(Dimensions.get("window").height - event.endCoordinates.screenY)));
    });
    const hide = Keyboard.addListener("keyboardWillHide", (event) => {
      animate(event);
      setHeight(0);
    });
    return () => {
      change.remove();
      hide.remove();
    };
  }, []);
  return height;
}
