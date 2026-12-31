import type { ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View, type KeyboardTypeOptions, type TextInputProps } from "react-native";
import { Plus } from "lucide-react-native";

import { Body, Label } from "@/components/Text";
import { iron, hybridWeight, hybridMetrics, ironNumberScaleCap, hybridType, isIron } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback, touchHitSlop } from "@/utils/touch";

/** Decimal keypad on phones; a comma or a point both work (see parseAmount). */
export const decimalKeyboard: KeyboardTypeOptions = "decimal-pad";

/**
 * A labelled input with its error beneath it, announced to screen readers. Pass inline for
 * fields that share a row: they split its width evenly. A stacked field must not flex, or a
 * sheet with a height cap squeezes it to nothing and the next control draws over it.
 */
export function Field({ label, error, suffix, inline = false, style, ...props }: TextInputProps & { label: string; error?: string | null; suffix?: string; inline?: boolean }) {
  const { palette, styles } = useNutritionStyles();
  return (
    <View style={[styles.field, inline && styles.fieldInline, style as object]}>
      <Label>{label}</Label>
      <View style={styles.inputRow}>
        <TextInput placeholderTextColor={palette.muted} accessibilityLabel={label} {...props} style={[styles.input, error ? styles.inputError : null]} />
        {suffix ? <Body style={styles.suffix}>{suffix}</Body> : null}
      </View>
      {error ? <Body accessibilityRole="alert" style={styles.error}>{error}</Body> : null}
    </View>
  );
}

/** A small, flat choice; at least 44 points tall. */
/** `inset`: the chip sits on a white group instead of the page, so phones fill it a shade darker. */
export function Chip({ label, selected = false, onPress, accessibilityLabel, disabled = false, inset = false }: { label: string; selected?: boolean; onPress: () => void; accessibilityLabel?: string; disabled?: boolean; inset?: boolean }) {
  const { styles } = useNutritionStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected, disabled }} disabled={disabled} hitSlop={touchHitSlop}
      onPress={onPress} style={pressableFeedback([styles.chip, inset && styles.chipInset, selected && styles.chipSelected, disabled && styles.chipDisabled])}>
      <Body numberOfLines={1} style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Body>
    </Pressable>
  );
}

/**
 * One metric: a dominant number with a quiet unit, an optional goal line and a thin bar capped
 * at 100%. Overages are words ("80 kcal over"), never a red bar.
 */
export function MetricLine({ label, value, unit, goalText, remaining, fraction, status, accessibilityLabel }: {
  label: string;
  value: string;
  unit: string;
  goalText?: string | null;
  remaining?: string | null;
  fraction?: number | null;
  status?: string | null;
  accessibilityLabel: string;
}) {
  const { styles } = useNutritionStyles();
  return (
    <View style={styles.metric} accessible accessibilityLabel={accessibilityLabel}>
      <View style={styles.metricHeader}>
        <Label>{label}</Label>
        {status ? <Label style={styles.metricStatus}>{status}</Label> : null}
      </View>
      <View style={styles.metricValueRow}>
        <Body maxFontSizeMultiplier={ironNumberScaleCap} style={styles.metricValue}>{value}</Body>
        <Body style={styles.metricUnit}>{unit}</Body>
        {goalText ? <Body style={styles.metricGoal}>{goalText}</Body> : null}
      </View>
      {fraction != null ? (
        <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.round(fraction * 1000) / 10}%` }]} /></View>
      ) : null}
      {remaining ? <Body style={styles.metricRemaining}>{remaining}</Body> : null}
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  const { styles } = useNutritionStyles();
  return (
    <View style={styles.sectionHeader}>
      <Label accessibilityRole="header" style={styles.sectionTitle}>{title}</Label>
      {action}
    </View>
  );
}

/** A plain text action, 44 points tall, in the accent colour. */
export function LinkButton({ label, onPress, accessibilityLabel, disabled = false, tone = "accent" }: { label: string; onPress: () => void; accessibilityLabel?: string; disabled?: boolean; tone?: "accent" | "danger" | "muted" }) {
  const { styles } = useNutritionStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled }} disabled={disabled} hitSlop={touchHitSlop} onPress={onPress} style={pressableFeedback(styles.link)}>
      <Body style={[styles.linkText, tone === "danger" && styles.danger, tone === "muted" && styles.mutedText, disabled && styles.disabledText]}>{label}</Body>
    </Pressable>
  );
}

/** A bordered 44-point + button, the same as the add button on the nutrition row. */
export function AddButton({ onPress, accessibilityLabel }: { onPress: () => void; accessibilityLabel: string }) {
  const { palette, styles } = useNutritionStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} hitSlop={touchHitSlop} onPress={onPress} style={pressableFeedback(styles.addButton)}>
      <Plus size={20} color={palette.accent} strokeWidth={2.4} />
    </Pressable>
  );
}

export const useNutritionStyles = createThemedStyles((palette) => StyleSheet.create({
  field: { gap: spacing.xs },
  fieldInline: { flex: 1, minWidth: 120 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  input: {
    minHeight: 48, flex: 1, minWidth: 0, borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 12,
    backgroundColor: palette.surface, paddingHorizontal: spacing.md, color: palette.ink, fontSize: 18, fontWeight: "600", fontVariant: ["tabular-nums"],
    ...iron({ minHeight: 52, borderColor: palette.surface })
  },
  inputError: { borderColor: palette.danger },
  suffix: { color: palette.muted, minWidth: 28 },
  error: { color: palette.danger, fontWeight: "600" },
  chip: {
    minHeight: 44, paddingHorizontal: spacing.md, borderRadius: isIron ? hybridMetrics.chipRadius : 999, borderWidth: 1, borderColor: palette.border,
    alignItems: "center", justifyContent: "center", backgroundColor: palette.surface, ...fastTouchStyle, ...iron({ borderWidth: 0 })
  },
  chipInset: iron({ backgroundColor: palette.surfaceAlt }) ?? {},
  chipSelected: { borderColor: palette.accent, backgroundColor: palette.accentSoft, ...iron({ backgroundColor: palette.ink }) },
  chipDisabled: { opacity: 0.45 },
  chipText: { color: palette.ink, fontWeight: "700", fontVariant: ["tabular-nums"] },
  chipTextSelected: { color: palette.accent, ...iron({ color: palette.background }) },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  metric: { gap: 4, paddingVertical: spacing.sm },
  metricHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  metricStatus: { color: palette.muted },
  metricValueRow: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: spacing.xs },
  metricValue: { color: palette.ink, fontSize: 34, lineHeight: 40, fontWeight: "800", fontVariant: ["tabular-nums"], ...iron({ ...hybridType.title1 }) },
  metricUnit: { color: palette.muted, fontWeight: "600", ...iron({ ...hybridWeight.demi, fontSize: 16 }) },
  metricGoal: { color: palette.muted, marginLeft: "auto", fontVariant: ["tabular-nums"] },
  metricRemaining: { color: palette.muted, fontVariant: ["tabular-nums"] },
  bar: { height: 4, borderRadius: 2, backgroundColor: palette.border, overflow: "hidden" },
  barFill: { height: 4, backgroundColor: palette.accent },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, minHeight: 44 },
  sectionTitle: { color: palette.muted },
  link: { minHeight: 44, justifyContent: "center", paddingHorizontal: 2 },
  addButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: isIron ? hybridMetrics.radius : 12, borderWidth: 1, borderColor: palette.border, ...fastTouchStyle },
  linkText: { color: palette.accent, fontWeight: "700" },
  danger: { color: palette.danger },
  mutedText: { color: palette.muted },
  disabledText: { opacity: 0.45 },
  row: {
    minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border, ...iron({ borderBottomWidth: 1 })
  },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { color: palette.ink, fontWeight: "600", fontSize: 16 },
  rowDetail: { color: palette.muted, fontVariant: ["tabular-nums"] },
  rowValue: { color: palette.ink, fontWeight: "700", fontVariant: ["tabular-nums"], ...iron({ ...hybridType.setValue }) },
  note: { color: palette.muted, fontSize: 14, lineHeight: 20 },
  reviewHeadline: { color: palette.ink, fontSize: 22, lineHeight: 28, fontWeight: "800", ...iron({ ...hybridType.largeTitle, fontSize: 26, lineHeight: 28 }) },
  reviewText: { color: palette.ink, fontSize: 16, lineHeight: 22 },
  notice: { color: palette.ink, fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, alignItems: "center" },
  // Classic sheets pad rows by 8; forms need the same inset as the sheet title.
  sheetBody: { gap: spacing.md, paddingBottom: spacing.md, paddingHorizontal: isIron ? 0 : spacing.sm },
  preview: { gap: 2, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border, ...iron({ borderTopWidth: 1 }) },
  previewValue: { color: palette.ink, fontWeight: "700", fontVariant: ["tabular-nums"] },
  /** Save stays in reach under a sheet that scrolls (phones). */
  sheetSave: { marginTop: spacing.sm },
  more: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface },
  toggleRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.md },
  checkbox: { width: 24, height: 24, borderRadius: isIron ? hybridMetrics.chipRadius : 6, borderWidth: 2, borderColor: palette.border, alignItems: "center", justifyContent: "center" },
  checkboxOn: { borderColor: palette.accent, backgroundColor: palette.accent },
  savedRow: {
    minHeight: 60, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderWidth: 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.surface, ...fastTouchStyle
  },
  savedRowSelected: { borderColor: palette.accent, backgroundColor: palette.accentSoft },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: palette.border, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: palette.accent, backgroundColor: palette.accent },
  divider: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingTop: spacing.xs },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: palette.border, ...iron({ height: 1 }) },
  dividerText: { color: palette.muted }
}));
