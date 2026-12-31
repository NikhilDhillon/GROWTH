import { Minus, Plus } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { tickHaptic } from "@/utils/haptics";
import { hybridMetrics, hybridType, ironNumberScaleCap } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";
import { clampStep, parseTyped } from "@/utils/typedNumber";

/**
 * The logger's big stepper: a 22 pt well with − and + (64 × 64, 18 pt corners) either side of
 * the label and value. Each step ticks, holding a button repeats it, and tapping the number types
 * one in. VoiceOver treats the whole well as one adjustable value; its double tap types too.
 */
export function Stepper({ label, value, display, unit, step, min = 0, max = 9999, onChange, spokenUnit, whole = false }: {
  label: string;
  value: number;
  /** What to show; defaults to the value. */
  display?: string;
  unit?: string;
  step: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  /** "pounds", "reps": how VoiceOver says the unit. */
  spokenUnit?: string;
  /** Reps: typing takes whole numbers only. */
  whole?: boolean;
}) {
  const { palette, styles } = useStyles();
  const [typed, setTyped] = useState<string | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const repeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopRepeat = () => {
    if (repeat.current) clearInterval(repeat.current);
    repeat.current = null;
  };
  useEffect(() => stopRepeat, []);
  const set = (next: number) => {
    const clamped = clampStep(next, min, max);
    if (clamped === latest.current) return stopRepeat();
    tickHaptic();
    latest.current = clamped;
    onChange(clamped);
  };
  const startRepeat = (by: number) => {
    stopRepeat();
    repeat.current = setInterval(() => set(latest.current + by), 110);
  };
  /** The number counts as it is typed, so Log always records what the well shows. */
  const type = (text: string) => {
    setTyped(text);
    const next = parseTyped(text, whole);
    if (next !== null) onChange(clampStep(next, min, max));
  };
  const shown = display ?? String(value);
  return (
    <View
      accessible={typed === null}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: `${shown}${spokenUnit ? ` ${spokenUnit}` : unit ? ` ${unit}` : ""}` }}
      accessibilityHint="Double tap to type a number"
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }, { name: "activate" }]}
      onAccessibilityAction={(event) => event.nativeEvent.actionName === "activate" ? setTyped("") : set(value + (event.nativeEvent.actionName === "increment" ? step : -step))}
      style={styles.well}
    >
      <Pressable accessibilityElementsHidden importantForAccessibility="no" disabled={value <= min} onPress={() => set(value - step)} onLongPress={() => startRepeat(-step)} onPressOut={stopRepeat} delayLongPress={350} style={pressableFeedback([styles.button, value <= min && styles.disabled])}>
        <Minus size={26} color={palette.ink} strokeWidth={2.4} />
      </Pressable>
      {typed === null ? (
        <Pressable accessibilityElementsHidden importantForAccessibility="no" onPress={() => setTyped("")} style={pressableFeedback(styles.center)}>
          <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={styles.label}>{label}</Text>
          <Text maxFontSizeMultiplier={ironNumberScaleCap} adjustsFontSizeToFit numberOfLines={1} style={styles.value}>
            {shown}{unit ? <Text style={styles.unit}> {unit}</Text> : null}
          </Text>
        </Pressable>
      ) : (
        <View style={styles.center}>
          <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[styles.label, { color: palette.accent }]}>{unit ? `${label}, ${unit}` : label}</Text>
          <TextInput autoFocus accessibilityLabel={`Type ${label.toLowerCase()}`} value={typed} onChangeText={type} onBlur={() => setTyped(null)}
            placeholder={shown} placeholderTextColor={palette.tertiary} keyboardType={whole ? "number-pad" : "decimal-pad"} maxLength={6}
            maxFontSizeMultiplier={ironNumberScaleCap} selectionColor={palette.accent} style={[styles.value, styles.input]} />
        </View>
      )}
      <Pressable accessibilityElementsHidden importantForAccessibility="no" disabled={value >= max} onPress={() => set(value + step)} onLongPress={() => startRepeat(step)} onPressOut={stopRepeat} delayLongPress={350} style={pressableFeedback([styles.button, value >= max && styles.disabled])}>
        <Plus size={26} color={palette.ink} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  well: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: 6, borderRadius: hybridMetrics.wellRadius, backgroundColor: palette.surface },
  button: { width: hybridMetrics.wellButton, height: hybridMetrics.wellButton, borderRadius: hybridMetrics.wellButtonRadius, alignItems: "center", justifyContent: "center", backgroundColor: palette.surfaceAlt },
  disabled: { opacity: 0.4 },
  center: { flex: 1, minWidth: 0, minHeight: hybridMetrics.wellButton, alignItems: "center", justifyContent: "center" },
  input: { alignSelf: "stretch", textAlign: "center", padding: 0, height: 42 },
  label: { color: palette.muted, ...hybridType.footnote },
  value: { color: palette.ink, ...hybridType.stepper },
  unit: { color: palette.muted, ...hybridType.callout, fontWeight: "600" }
}));
