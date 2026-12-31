import type { RefObject } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { Check, ChevronLeft, ChevronRight, Minus } from "lucide-react-native";

import { Body, Label } from "@/components/Text";
import { addCalendarDays } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import { hybridWeight, hybridMetrics, ironNumberScaleCap, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback, touchHitSlop } from "@/utils/touch";

/**
 * The nutrition pieces on phones (Hybrid): a 7-day strip to move between days, a large tabular
 * number, small side-by-side meters and a checklist circle.
 */

/** Seven days ending at `end`. The chevrons move the selection a week at a time, never past today. */
export function DayStrip({ date, end, today, onSelect, onShift }: {
  date: CalendarDate;
  end: CalendarDate;
  today: CalendarDate;
  onSelect: (date: CalendarDate) => void;
  onShift: (weeks: -1 | 1) => void;
}) {
  const { palette, styles } = useNutritionPartStyles();
  const days = Array.from({ length: 7 }, (_, index) => addCalendarDays(end, index - 6));
  const atToday = end >= today;
  return (
    <View style={styles.strip}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous week" hitSlop={touchHitSlop} onPress={() => onShift(-1)} style={pressableFeedback(styles.stripArrow)}>
        <ChevronLeft size={20} color={palette.muted} strokeWidth={2.2} />
      </Pressable>
      {days.map((day) => {
        const selected = day === date;
        const future = day > today;
        const parsed = new Date(`${day}T12:00:00Z`);
        return (
          <Pressable key={day} accessibilityRole="button" accessibilityState={{ selected, disabled: future }} disabled={future}
            accessibilityLabel={`${parsed.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}${day === today ? ", today" : ""}`}
            onPress={() => onSelect(day)} style={pressableFeedback([styles.stripDay, selected && styles.stripDaySelected, future && styles.stripDayFuture])}>
            <Label maxFontSizeMultiplier={1.3} style={selected ? styles.stripTextSelected : undefined}>{parsed.toLocaleDateString(undefined, { weekday: "narrow", timeZone: "UTC" })}</Label>
            <Body numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.stripNumber, day === today && styles.stripToday, selected && styles.stripTextSelected]}>{Number(day.slice(8))}</Body>
          </Pressable>
        );
      })}
      <Pressable accessibilityRole="button" accessibilityLabel="Next week" accessibilityState={{ disabled: atToday }} disabled={atToday} hitSlop={touchHitSlop}
        onPress={() => onShift(1)} style={pressableFeedback([styles.stripArrow, atToday && styles.stripDayFuture])}>
        <ChevronRight size={20} color={palette.muted} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}

/** A thin bar, capped at 100%: overages are said in words, never drawn. */
export function Meter({ fraction }: { fraction: number }) {
  const { styles } = useNutritionPartStyles();
  return <View style={styles.meter}><View style={[styles.meterFill, { width: `${Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10}%` }]} /></View>;
}

/** One of the two small meters under the hero: protein and water. */
export function MiniStat({ label, value, unit, target, fraction, accessibilityLabel }: {
  label: string;
  value: string;
  unit: string;
  target: string | null;
  fraction: number | null;
  accessibilityLabel: string;
}) {
  const { styles } = useNutritionPartStyles();
  return (
    <View style={styles.mini} accessible accessibilityLabel={accessibilityLabel}>
      <Label>{label}</Label>
      <View style={styles.valueRow}>
        <Body maxFontSizeMultiplier={ironNumberScaleCap} style={styles.miniNumber}>{value}</Body>
        <Body style={styles.unit}>{target ? `/ ${target} ${unit}` : unit}</Body>
      </View>
      {fraction !== null ? <Meter fraction={fraction} /> : null}
    </View>
  );
}

/** The checklist mark for a supplement: empty, ticked (taken) or a dash (skipped). */
export function CheckCircle({ state }: { state: "none" | "taken" | "skipped" }) {
  const { palette, styles } = useNutritionPartStyles();
  return (
    <View style={[styles.circle, state === "taken" && styles.circleTaken]}>
      {state === "taken" ? <Check size={16} strokeWidth={3} color={palette.onAction} /> : state === "skipped" ? <Minus size={16} strokeWidth={3} color={palette.muted} /> : null}
    </View>
  );
}

/**
 * A big number field: label above, the number large in the box, the unit pinned inside on the
 * right. No lineHeight on the input, so iOS keeps the number vertically centred.
 */
export function AmountField({ label, unit, error, inputRef, ...props }: TextInputProps & { label: string; unit: string; error?: string | null; inputRef?: RefObject<TextInput | null> }) {
  const { palette, styles } = useNutritionPartStyles();
  return (
    <View style={styles.amount}>
      <Label>{label}</Label>
      <View style={[styles.amountBox, error ? styles.amountBoxError : null]}>
        <TextInput ref={inputRef} placeholderTextColor={palette.muted} accessibilityLabel={label} keyboardType="decimal-pad" inputMode="decimal" returnKeyType="done" {...props} style={styles.amountInput} />
        <Body style={styles.amountUnit}>{unit}</Body>
      </View>
      {error ? <Body accessibilityRole="alert" style={styles.amountError}>{error}</Body> : null}
    </View>
  );
}

export const useNutritionPartStyles = createThemedStyles((palette) => StyleSheet.create({
  strip: { flexDirection: "row", alignItems: "stretch", gap: 4 },
  stripArrow: { width: 28, alignItems: "center", justifyContent: "center", ...fastTouchStyle },
  stripDay: { flex: 1, minWidth: 0, minHeight: 60, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: hybridMetrics.radius, ...fastTouchStyle },
  stripDaySelected: { backgroundColor: palette.accent },
  stripDayFuture: { opacity: 0.3 },
  stripNumber: { color: palette.ink, ...hybridType.setValue },
  stripToday: { color: palette.accent },
  stripTextSelected: { color: palette.onAction },
  card: { gap: spacing.lg, backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg },
  overline: { color: palette.muted, ...hybridType.overline },
  dayNote: { color: palette.muted, ...hybridType.footnote },
  checkRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingRight: spacing.lg },
  checkMain: { flex: 1, minWidth: 0, minHeight: 52, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingLeft: spacing.lg, paddingVertical: spacing.sm },
  checkTitle: { color: palette.ink, ...hybridType.body },
  hero: { gap: spacing.xs },
  heroNumber: { color: palette.ink, ...hybridWeight.bold, fontSize: 64, lineHeight: 72, fontVariant: ["tabular-nums"] },
  valueRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.xs, flexWrap: "wrap" },
  unit: { color: palette.muted, ...hybridWeight.demi, fontSize: 16, lineHeight: 20 },
  minis: { flexDirection: "row", gap: spacing.lg },
  mini: { flex: 1, minWidth: 0, gap: spacing.xs },
  miniNumber: { color: palette.ink, ...hybridWeight.bold, fontSize: 30, lineHeight: 38, fontVariant: ["tabular-nums"] },
  meter: { height: 4, borderRadius: 2, backgroundColor: palette.surfaceAlt, overflow: "hidden" },
  meterFill: { height: 4, borderRadius: 2, backgroundColor: palette.accent },
  circle: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: palette.border, alignItems: "center", justifyContent: "center" },
  circleTaken: { borderColor: palette.accent, backgroundColor: palette.accent },
  amount: { flex: 1, minWidth: 0, gap: spacing.xs },
  amountBox: { height: 72, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "transparent", borderRadius: hybridMetrics.radius, backgroundColor: palette.surface },
  amountBoxError: { borderColor: palette.danger },
  amountInput: { flex: 1, alignSelf: "stretch", minWidth: 0, paddingLeft: spacing.md, paddingRight: 52, paddingVertical: 0, color: palette.ink, ...hybridWeight.bold, fontSize: 34, fontVariant: ["tabular-nums"], textAlignVertical: "center" },
  amountUnit: { position: "absolute", right: spacing.md, color: palette.muted, ...hybridType.label },
  amountError: { color: palette.danger, fontWeight: "600" },
  nameBox: { height: 56, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "transparent", borderRadius: hybridMetrics.radius, backgroundColor: palette.surface },
  nameInput: { flex: 1, alignSelf: "stretch", minWidth: 0, paddingHorizontal: spacing.md, paddingVertical: 0, color: palette.ink, fontSize: 17 },
  starButton: { width: 52, alignSelf: "stretch", alignItems: "center", justifyContent: "center", ...fastTouchStyle },
  quickRow: { minHeight: 56, flexDirection: "row", alignItems: "stretch", overflow: "hidden" },
  quickMain: { flex: 1, minWidth: 0, justifyContent: "center", gap: 2, paddingLeft: spacing.lg, paddingVertical: spacing.sm },
  quickName: { flexDirection: "row", alignItems: "center", gap: 6 },
  quickAdd: { width: 56, alignItems: "center", justifyContent: "center", ...fastTouchStyle },
  quickRowSelected: { backgroundColor: palette.accentSoft },
  summary: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
  waterRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap", paddingHorizontal: spacing.lg, paddingVertical: spacing.md }
}));
