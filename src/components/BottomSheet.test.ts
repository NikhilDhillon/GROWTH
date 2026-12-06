import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ keyboardHeight: 0, dismiss: vi.fn() }));
vi.mock("react", async (original) => ({ ...await original<typeof import("react")>(), useEffect: () => undefined, useRef: (initial: unknown) => ({ current: initial }) }));
vi.mock("react-native", () => {
  const value = () => ({ interpolate: () => 0, setValue: () => undefined });
  return {
    Animated: { Value: function () { return value(); }, View: "Animated.View", timing: () => ({ start: () => undefined }) },
    Easing: { out: () => undefined, cubic: undefined }, Keyboard: { dismiss: env.dismiss }, Platform: { OS: "ios", select: (choices: { ios?: unknown; default?: unknown }) => choices.ios ?? choices.default },
    Pressable: "Pressable", StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, absoluteFillObject: {} }, Text: "Text", View: "View",
    useColorScheme: () => "light", useWindowDimensions: () => ({ width: 393, height: 852 })
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));
vi.mock("lucide-react-native", () => ({ X: "X" }));
vi.mock("@/utils/keyboard", () => ({ useKeyboardHeight: () => env.keyboardHeight }));

import { BottomSheet } from "./BottomSheet";

type Element = { type: unknown; props: Record<string, any> };
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}
const onClose = vi.fn();
const render = () => elements(BottomSheet({ title: "Exercises", onClose, children: "list" }));
const flat = (style: unknown): Record<string, unknown> => Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : (style as Record<string, unknown>) ?? {};
const sheet = () => render().find((item) => item.props.accessibilityViewIsModal)!;
/** The first Pressable is the dimmed backdrop that fills the space around the sheet. */
const backdrop = () => render().find((item) => item.type === "Pressable")!;

beforeEach(() => { env.keyboardHeight = 0; env.dismiss.mockReset(); onClose.mockReset(); vi.stubGlobal("React", React); });
afterEach(() => vi.unstubAllGlobals());

describe("BottomSheet and the keyboard", () => {
  it("without the keyboard, a tap outside closes the sheet", () => {
    expect(backdrop().props.accessibilityLabel).toBe("Close Exercises");
    backdrop().props.onPress();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(env.dismiss).not.toHaveBeenCalled();
    expect(flat(sheet().props.style).maxHeight).toBe(Math.floor(852 * 0.88));
  });

  it("with the keyboard up, a tap outside only hides the keyboard", () => {
    env.keyboardHeight = 336;
    expect(backdrop().props.accessibilityLabel).toBe("Hide keyboard");
    backdrop().props.onPress();
    expect(env.dismiss).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("with the keyboard up, the sheet rests on it and its header stays on screen", () => {
    env.keyboardHeight = 336;
    const layer = render()[0];
    expect(flat(layer.props.style).paddingBottom).toBe(336);
    const maxHeight = flat(sheet().props.style).maxHeight as number;
    expect(852 - 336 - maxHeight).toBeGreaterThanOrEqual(59);
  });

  it("a tap on the header hides the keyboard, and the close button still closes", () => {
    env.keyboardHeight = 336;
    const header = render().find((item) => item.type === "Pressable" && item.props.accessible === false)!;
    header.props.onPress();
    expect(env.dismiss).toHaveBeenCalledTimes(1);
    const close = render().filter((item) => item.type === "Pressable" && item.props.accessibilityLabel === "Close Exercises").at(-1)!;
    close.props.onPress();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
