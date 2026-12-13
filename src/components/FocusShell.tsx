import { ReactNode, useEffect, useRef } from "react";
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronDown, X } from "lucide-react-native";

import { Body } from "@/components/Text";
import { focusChrome, ironFocusChrome } from "@/services/workouts/flowLayout";
import { useReduceMotion } from "@/components/ironMotion";
import { iron, ironFont, ironMetrics, ironType, isIron } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";
import { formatElapsedWorkoutTime } from "@/utils/workout";

/**
 * Flow mode's whole screen: no app header or navigation, only a close button,
 * the workout clock and progress. Content fades in whenever its step changes.
 */
export function FocusShell({ startedAt, now, position, closeLabel = "Workout options", onClose, stepKey, children, onMinimise, liftLabel }: {
  startedAt: string;
  now: number;
  /** "2 / 4" exercises, when there is a plan. */
  position?: string | null;
  closeLabel?: string;
  onClose: () => void;
  /** Changing it fades the content in again, e.g. on a new exercise. */
  stepKey: string;
  children: ReactNode;
  /** Phones (Iron): leave the screen while the workout keeps running. */
  onMinimise?: () => void;
  /** Phones (Iron): "Lift 1 of 5", shown with the clock. */
  liftLabel?: string | null;
}) {
  const { palette, styles } = useStyles();
  const opacity = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (isIron && reduceMotion) { opacity.setValue(1); return; }
    // iPhone: the step can change several times inside one fade (plan, opening, first
    // lift). A native-driven fade restarted that fast can stay at 0, so stop it first
    // and drive this short fade from JS.
    if (isIron) opacity.stopAnimation();
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" && !isIron }).start();
  }, [opacity, reduceMotion, stepKey]);
  if (isIron) {
    const clock = formatElapsedWorkoutTime(startedAt, now).replace(/^00:/, "");
    return (
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <View style={styles.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Minimise workout, it keeps running" hitSlop={touchHitSlop} onPress={onMinimise ?? onClose} style={pressableFeedback(styles.close)}>
            <ChevronDown size={22} color={palette.ink} strokeWidth={2.2} />
          </Pressable>
          <Body numberOfLines={1} style={styles.ironBarTitle}>{[liftLabel, clock].filter(Boolean).join(" · ")}</Body>
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel === "Workout options" ? "Finish or leave the workout" : closeLabel} hitSlop={touchHitSlop} onPress={onClose} style={pressableFeedback(styles.ironFinish)}>
            <Body style={styles.ironFinishText}>{closeLabel === "Workout options" ? "Finish" : "Close"}</Body>
          </Pressable>
        </View>
        <Animated.View style={[styles.content, { opacity }]}>{children}</Animated.View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} hitSlop={touchHitSlop} onPress={onClose} style={pressableFeedback(styles.close)}>
          <X size={18} color={palette.ink} />
        </Pressable>
        <Body style={styles.clock}>{formatElapsedWorkoutTime(startedAt, now)}</Body>
        <Body style={styles.position}>{position ?? ""}</Body>
      </View>
      <Animated.View style={[styles.content, { opacity }]}>{children}</Animated.View>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingTop: spacing.sm, minHeight: focusChrome.bar,
    ...iron({ paddingHorizontal: ironFocusChrome.contentPaddingX - 8, paddingTop: 0, height: ironFocusChrome.bar, gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: palette.border }) },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: palette.surfaceAlt, ...iron({ width: 44, height: 44, borderRadius: ironMetrics.radius, backgroundColor: "transparent" }) },
  ironBarTitle: { flex: 1, textAlign: "center", color: palette.ink, ...ironType.label, fontSize: 15, lineHeight: 18, fontVariant: ["tabular-nums"] },
  ironFinish: { minHeight: 36, minWidth: 64, paddingHorizontal: spacing.md, borderRadius: ironMetrics.radius, borderWidth: 1, borderColor: palette.border, alignItems: "center", justifyContent: "center" },
  ironFinishText: { color: palette.ink, ...ironFont.heavy, fontSize: 15, lineHeight: 18, letterSpacing: 1.2, textTransform: "uppercase" },
  clock: { color: palette.muted, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  position: { minWidth: 36, textAlign: "right", color: palette.muted, fontSize: 14, fontWeight: "700" },
  content: { flex: 1, width: "100%", maxWidth: focusChrome.maxContentWidth, alignSelf: "center", paddingHorizontal: focusChrome.contentPaddingX, paddingBottom: focusChrome.contentPaddingBottom,
    ...iron({ paddingHorizontal: ironFocusChrome.contentPaddingX, paddingBottom: ironFocusChrome.contentPaddingBottom }) }
}));
