import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleProp, Text, TextStyle } from "react-native";

/** Follows the system Reduce Motion setting; animations become instant when it is on. */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (alive) setReduce(value); }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => { alive = false; subscription.remove(); };
  }, []);
  return reduce;
}

/**
 * A number that rolls up or down into its new value (150ms, ease-out), the way a
 * counter turns. Under Reduce Motion it just changes.
 */
export function RollingText({ text, value, style, maxFontSizeMultiplier }: { text: string; value: number; style: StyleProp<TextStyle>; maxFontSizeMultiplier?: number }) {
  const reduce = useReduceMotion();
  const offset = useRef(new Animated.Value(0)).current;
  const previous = useRef(value);
  useEffect(() => {
    const direction = value > previous.current ? 1 : value < previous.current ? -1 : 0;
    previous.current = value;
    if (!direction || reduce) return;
    offset.setValue(direction * 18);
    Animated.timing(offset, { toValue: 0, duration: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [offset, reduce, value]);
  return <Animated.View style={{ transform: [{ translateY: offset }] }}>
    <Text maxFontSizeMultiplier={maxFontSizeMultiplier} style={style}>{text}</Text>
  </Animated.View>;
}

/** Counts from `from` up to `to` over 600ms when it first shows; instant under Reduce Motion. */
export function useCountUp(from: number, to: number, enabled: boolean) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(enabled && !reduce ? from : to);
  useEffect(() => {
    if (!enabled || reduce || from === to) { setShown(to); return; }
    const progress = new Animated.Value(0);
    const id = progress.addListener(({ value }) => setShown(from + (to - from) * value));
    Animated.timing(progress, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(() => setShown(to));
    return () => progress.removeListener(id);
  }, [enabled, from, reduce, to]);
  return shown;
}
