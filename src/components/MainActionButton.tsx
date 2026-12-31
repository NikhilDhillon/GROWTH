import { Check } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { restClock, spokenDuration } from "@/components/WorkoutStrip";
import { confirmHaptic, warningHaptic } from "@/utils/haptics";
import { hybridMetrics, hybridType, ironNumberScaleCap } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { createPressGate } from "@/utils/pressGate";
import { pressableFeedback } from "@/utils/touch";

const doubleTapMs = 600;

export type MainActionRest = { left: number; total: number };

/**
 * The logger's main button. Idle it logs the prefilled set ("✓ Log 215 × 7"); while resting it
 * becomes the timer ("1:10 · Skip rest") with a progress bar along its bottom edge,
 * and −15 / +15 sit either side. Logging gives a success haptic, ten seconds left a warning.
 */
export function MainActionButton({ label, spokenLabel, onLog, rest, onSkip, onAdjust, disabled, size = "logger" }: {
  label: string;
  spokenLabel?: string;
  onLog: () => void;
  rest?: MainActionRest | null;
  onSkip?: () => void;
  onAdjust?: (seconds: number) => void;
  disabled?: boolean;
  size?: "logger" | "page";
}) {
  const { palette, styles } = useStyles();
  const resting = Boolean(rest && rest.left > 0);
  const warned = useRef(false);
  // Log and Skip rest share one spot, so a double tap must not log twice or skip the rest it just started.
  const press = useRef(createPressGate(doubleTapMs)).current;
  useEffect(() => {
    if (!rest || rest.left > 10.5) warned.current = false;
    else if (!warned.current && rest.left > 0) {
      warned.current = true;
      warningHaptic();
    }
  }, [rest]);

  if (resting && rest) {
    const progress = Math.max(0, Math.min(1, 1 - rest.left / Math.max(1, rest.total)));
    return (
      <View style={styles.restRow}>
        {onAdjust ? <AdjustButton seconds={-15} onPress={() => onAdjust(-15)} /> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Skip rest, ${spokenDuration(rest.left)} left`}
          onPress={() => press(onSkip)}
          style={pressableFeedback([styles.button, styles.restButton, size === "page" && styles.pageButton])}
        >
          <Text maxFontSizeMultiplier={ironNumberScaleCap} style={styles.timer}>{restClock(rest.left)}</Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={styles.restCaption}>Skip rest</Text>
          <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} /></View>
        </Pressable>
        {onAdjust ? <AdjustButton seconds={15} onPress={() => onAdjust(15)} /> : null}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spokenLabel ?? label}
      disabled={disabled}
      onPress={() => press(() => {
        confirmHaptic();
        onLog();
      })}
      style={pressableFeedback([styles.button, size === "page" && styles.pageButton, disabled && styles.disabled])}
    >
      <View style={styles.logRow}>
        <Check size={22} color={palette.onAction} strokeWidth={3} />
        <Text numberOfLines={1} adjustsFontSizeToFit style={styles.logText}>{label}</Text>
      </View>
    </Pressable>
  );
}

function AdjustButton({ seconds, onPress }: { seconds: number; onPress: () => void }) {
  const { styles } = useStyles();
  const text = seconds > 0 ? `+${seconds}` : `−${Math.abs(seconds)}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={seconds > 0 ? `Add ${seconds} seconds` : `Take off ${Math.abs(seconds)} seconds`} onPress={onPress} style={pressableFeedback(styles.adjust)}>
      <Text maxFontSizeMultiplier={1.3} style={styles.adjustText}>{text}</Text>
      <Text maxFontSizeMultiplier={1.3} style={styles.adjustUnit}>sec</Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  button: { flex: 1, minHeight: hybridMetrics.heroButton, borderRadius: hybridMetrics.radius, backgroundColor: palette.action, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg, overflow: "hidden" },
  pageButton: { minHeight: hybridMetrics.button },
  disabled: { opacity: 0.45 },
  logRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  logText: { color: palette.onAction, ...hybridType.headline, fontSize: 19, lineHeight: 24, fontVariant: ["tabular-nums"] },
  restRow: { flex: 1, flexDirection: "row", gap: spacing.sm },
  restButton: { backgroundColor: palette.surface, paddingVertical: spacing.xs },
  timer: { color: palette.ink, ...hybridType.timer, lineHeight: 38 },
  restCaption: { color: palette.accent, ...hybridType.label, marginBottom: 4 },
  track: { position: "absolute", left: 0, right: 0, bottom: 0, height: 4, backgroundColor: palette.border },
  fill: { height: 4, backgroundColor: palette.accent },
  adjust: { width: hybridMetrics.heroButton, minHeight: hybridMetrics.heroButton, borderRadius: hybridMetrics.radius, alignItems: "center", justifyContent: "center", backgroundColor: palette.surfaceAlt },
  adjustText: { color: palette.ink, ...hybridType.headline, fontVariant: ["tabular-nums"] },
  adjustUnit: { color: palette.muted, fontSize: 11, lineHeight: 14 }
}));
