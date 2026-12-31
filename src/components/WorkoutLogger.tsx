import { ChevronDown, ChevronRight, MoreHorizontal, Plus, X } from "lucide-react-native";
import type { ReactNode } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MainActionButton, type MainActionRest } from "@/components/MainActionButton";
import { PlanChips, type PlanChip } from "@/components/PlanChips";
import { SetTable, type SetTableRow } from "@/components/SetTable";
import { Stepper } from "@/components/Stepper";
import { hybridMetrics, hybridType, ironNumberScaleCap } from "@/utils/ironTheme";
import { keyboardScrollProps, useKeyboardHeight } from "@/utils/keyboard";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";

export type LoggerChips = {
  items: PlanChip[];
  disabled: boolean;
  onActivate: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, targetId: string, placement: "before" | "after") => void;
  onPair: (id: string, targetId: string) => void;
  onUnlink: (id: string) => void;
  onAdd: () => void;
};

export type LoggerConsole = {
  /** "Set 2", "Warm-up", "Fix set 2". */
  setLabel: string;
  /** "prefilled · 45 + 35 + 5 a side". */
  plateNote?: string | null;
  weight: { value: number; step: number; unit: string; display: string; spokenUnit: string; hidden?: boolean };
  reps: number;
  onWeight: (value: number) => void;
  onReps: (value: number) => void;
  main: { label: string; spoken: string; onLog: () => void; disabled?: boolean };
  rest: MainActionRest | null;
  onSkipRest: () => void;
  onAdjustRest: (seconds: number) => void;
  /** While resting: what comes next and why. */
  next: { title: string; value: string; reason: string | null } | null;
  onMore: () => void;
  /** While a logged set is being corrected: leave it as it was. */
  onCancel?: (() => void) | null;
  /** Replaces the controls with a line, e.g. "Saving Bench Press…". */
  status?: string | null;
};

/**
 * The Hybrid's one workout logger (section 5.2/5.3 of the redesign): exercise info at the top, the
 * controls in the bottom third. Purely presentational: GuidedWorkoutScreen owns the workout and passes
 * the numbers and handlers in, so saving, supersets, swaps and rest keep their one implementation.
 */
export function WorkoutLogger({ workoutName, meta, onMinimise, onFinish, finishLabel = "Finish", finishDisabled, onWorkoutMenu, chips, exercise, rows, then, console, footer, error, banner, children }: {
  workoutName: string;
  /** "18:42 · 4 of 16 sets" */
  meta: string;
  onMinimise: () => void;
  onFinish: () => void;
  finishLabel?: string;
  finishDisabled?: boolean;
  onWorkoutMenu: () => void;
  chips: LoggerChips | null;
  exercise: { name: string; detail?: string | null; plan?: string | null; lastTime?: { ago: string; sets: string } | null; note?: string | null; onPress: () => void } | null;
  rows: SetTableRow[];
  then: Array<{ key: string; name: string; detail: string | null }>;
  console: LoggerConsole | null;
  /** With children: the page's one action, held at the bottom. */
  footer?: ReactNode;
  error?: string | null;
  banner?: string | null;
  /** Replaces the exercise area, for the plan builder, a pending save or a blocked draft. */
  children?: ReactNode;
}) {
  const { palette, styles } = useStyles();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Minimise workout" accessibilityHint="The workout keeps running above the tab bar" hitSlop={touchHitSlop} onPress={onMinimise} style={pressableFeedback(styles.circle)}>
          <ChevronDown size={24} color={palette.ink} strokeWidth={2.4} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${workoutName}, ${meta}`} accessibilityHint="Opens workout options" onPress={onWorkoutMenu} style={pressableFeedback(styles.headerCenter)}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.headerTitle}>{workoutName}</Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.headerMeta}>{meta}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={finishLabel === "Finish" ? "Finish workout" : finishLabel} disabled={finishDisabled} hitSlop={{ top: 6, bottom: 6, left: 4, right: 8 }} onPress={onFinish} style={pressableFeedback([styles.finish, finishDisabled && styles.disabled])}>
          <Text maxFontSizeMultiplier={1.4} style={styles.finishText}>{finishLabel}</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.flex} contentContainerStyle={styles.scroll} {...keyboardScrollProps} showsVerticalScrollIndicator={false}>
        {chips?.items.length ? (
          <View style={styles.chips}>
            <PlanChips layout="strip" items={chips.items} disabled={chips.disabled} onActivate={chips.onActivate} onRemove={chips.onRemove} onMove={chips.onMove}
              onPair={chips.onPair} onUnlink={chips.onUnlink}
              trailing={<Pressable accessibilityRole="button" accessibilityLabel="Add an exercise" disabled={chips.disabled} hitSlop={touchHitSlop} onPress={chips.onAdd} style={pressableFeedback(styles.addChip)}>
                <Plus size={18} color={palette.accent} strokeWidth={2.4} />
              </Pressable>} />
          </View>
        ) : null}
        {banner ? <Text accessibilityRole="alert" style={styles.banner}>{banner}</Text> : null}
        {children ?? (exercise ? (
          <>
            <Pressable accessibilityRole="button" accessibilityHint="Shows every earlier session and its sets" onPress={exercise.onPress} style={pressableFeedback(styles.titleBlock)}>
              {exercise.detail ? <Text numberOfLines={1} maxFontSizeMultiplier={1.5} style={styles.titleDetail}>{exercise.detail}</Text> : null}
              <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4} style={styles.title}>{exercise.name}</Text>
              {exercise.plan ? <Text maxFontSizeMultiplier={1.5} style={styles.plan}>{exercise.plan}</Text> : null}
              {exercise.note ? <Text numberOfLines={2} style={styles.note}>{exercise.note}</Text> : null}
              {exercise.lastTime ? <View style={styles.lastTime}>
                <View style={styles.lastTimeCopy}>
                  <Text maxFontSizeMultiplier={1.5} style={styles.lastTimeLabel}>{`Last time · ${exercise.lastTime.ago}`}</Text>
                  <Text maxFontSizeMultiplier={1.5} style={styles.lastTimeSets}>{exercise.lastTime.sets}</Text>
                </View>
                <ChevronRight size={18} color={palette.tertiary} strokeWidth={2.4} />
              </View> : null}
            </Pressable>
            {rows.length ? <SetTable rows={rows} /> : null}
            {then.length ? (
              <View style={styles.then}>
                {then.map((item) => (
                  <View key={item.key} style={styles.thenRow}>
                    <Text style={styles.thenLabel}>Then</Text>
                    <Text numberOfLines={1} style={styles.thenName}>{item.name}</Text>
                    {item.detail ? <Text style={styles.thenDetail}>{item.detail}</Text> : null}
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : null)}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </ScrollView>
      {console && !children ? <Console console={console} /> : null}
      {footer ? <SafeAreaView edges={["bottom"]} style={styles.console}>{footer}</SafeAreaView> : null}
    </SafeAreaView>
  );
}

function Console({ console: c }: { console: LoggerConsole }) {
  const { styles } = useStyles();
  const { palette } = useStyles();
  const resting = Boolean(c.rest && c.rest.left > 0);
  // Typing a weight lifts the console onto the keyboard, so the number and Log stay in view.
  const keyboard = useKeyboardHeight();
  return (
    <SafeAreaView edges={keyboard ? [] : ["bottom"]} style={[styles.console, keyboard > 0 && { marginBottom: keyboard }]}>
      {c.status ? <Text accessibilityRole="alert" style={styles.status}>{c.status}</Text> : resting ? (
        <>
          {c.next ? (
            <View style={styles.nextCard}>
              <View accessible accessibilityLabel={`${c.next.title}, ${c.next.value}. ${c.next.reason ?? ""}`} style={styles.nextCopy}>
                <Text style={styles.nextTitle}>{c.next.title}</Text>
                {c.next.value ? <Text maxFontSizeMultiplier={ironNumberScaleCap + 0.2} style={styles.nextValue}>{c.next.value}</Text> : null}
                {c.next.reason ? <Text maxFontSizeMultiplier={1.6} style={styles.reason}>{c.next.reason}</Text> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Set options" accessibilityHint="Warm-up, note, history, swap and more" onPress={c.onMore} style={pressableFeedback(styles.nextMore)}>
                <MoreHorizontal size={22} color={palette.ink} strokeWidth={2.4} />
              </Pressable>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <View style={styles.consoleTop}>
            <Text style={styles.setLabel}>{c.setLabel}</Text>
            {c.plateNote ? <Text numberOfLines={1} style={styles.plateNote}>{c.plateNote}</Text> : null}
          </View>
          {c.weight.hidden ? null : <Stepper label="Weight" value={c.weight.value} display={c.weight.display} unit={c.weight.unit} spokenUnit={c.weight.spokenUnit} step={c.weight.step} onChange={c.onWeight} />}
          <Stepper label="Reps" value={c.reps} step={1} min={1} max={100} whole spokenUnit="reps" onChange={c.onReps} />
        </>
      )}
      {/* One button through both states, so it can tell a double tap from two decisions. */}
      {c.status ? null : (
        <View style={styles.actionRow}>
          {!resting && c.onCancel ? <Pressable accessibilityRole="button" accessibilityLabel="Cancel correction" onPress={() => { Keyboard.dismiss(); c.onCancel?.(); }} style={pressableFeedback(styles.more)}>
            <X size={26} color={palette.ink} strokeWidth={2.4} />
          </Pressable> : null}
          {resting ? null : <Pressable accessibilityRole="button" accessibilityLabel="Set options" accessibilityHint="Warm-up, note, history, swap and more" onPress={() => { Keyboard.dismiss(); c.onMore(); }} style={pressableFeedback(styles.more)}>
            <MoreHorizontal size={26} color={palette.ink} strokeWidth={2.4} />
          </Pressable>}
          <MainActionButton key="main" label={c.main.label} spokenLabel={c.main.spoken} onLog={() => { Keyboard.dismiss(); c.main.onLog(); }} disabled={c.main.disabled}
            rest={resting ? c.rest : null} onSkip={c.onSkipRest} onAdjust={c.onAdjustRest} />
        </View>
      )}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: hybridMetrics.margin, paddingVertical: spacing.sm },
  circle: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.surface, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, minWidth: 0, alignItems: "center" },
  headerTitle: { color: palette.ink, ...hybridType.callout, fontWeight: "600" },
  headerMeta: { color: palette.muted, ...hybridType.footnote, fontVariant: ["tabular-nums"] },
  // Quiet on purpose: Log is the button to reach for while sets are left.
  finish: { minHeight: 40, paddingHorizontal: spacing.lg, borderRadius: 20, backgroundColor: palette.surface, alignItems: "center", justifyContent: "center" },
  finishText: { color: palette.accent, ...hybridType.callout, fontWeight: "600" },
  disabled: { opacity: 0.45 },
  scroll: { paddingBottom: spacing.xl, gap: spacing.lg },
  chips: { marginHorizontal: -0 },
  addChip: { width: 40, minHeight: hybridMetrics.chip, borderRadius: hybridMetrics.chipRadius, alignItems: "center", justifyContent: "center", backgroundColor: palette.surface },
  banner: { marginHorizontal: hybridMetrics.margin, padding: spacing.md, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface, color: palette.ink, ...hybridType.footnote },
  titleBlock: { paddingHorizontal: hybridMetrics.loggerMargin, gap: 4 },
  titleDetail: { color: palette.muted, ...hybridType.footnote, fontWeight: "600" },
  title: { color: palette.ink, ...hybridType.title1 },
  // As wide as the set table under it.
  lastTime: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.sm, marginHorizontal: hybridMetrics.margin - hybridMetrics.loggerMargin, paddingHorizontal: spacing.lg, paddingVertical: 10, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface },
  lastTimeCopy: { flex: 1, minWidth: 0, gap: 2 },
  lastTimeLabel: { color: palette.muted, ...hybridType.footnote },
  lastTimeSets: { color: palette.ink, ...hybridType.headline, fontVariant: ["tabular-nums"] },
  plan: { color: palette.muted, ...hybridType.callout, fontVariant: ["tabular-nums"] },
  note: { color: palette.muted, ...hybridType.footnote, fontStyle: "italic" },
  then: { paddingHorizontal: hybridMetrics.loggerMargin, gap: spacing.sm },
  thenRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  thenLabel: { color: palette.muted, ...hybridType.footnote, minWidth: 36 },
  thenName: { flex: 1, minWidth: 0, color: palette.muted, ...hybridType.callout },
  thenDetail: { color: palette.muted, ...hybridType.callout, fontVariant: ["tabular-nums"] },
  error: { marginHorizontal: hybridMetrics.margin, color: palette.danger, ...hybridType.footnote },
  console: { gap: spacing.sm, paddingHorizontal: hybridMetrics.margin, paddingTop: spacing.md, paddingBottom: spacing.sm, backgroundColor: palette.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
  consoleTop: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: spacing.md, paddingHorizontal: 4 },
  setLabel: { color: palette.ink, ...hybridType.headline },
  plateNote: { flexShrink: 1, color: palette.muted, ...hybridType.footnote, fontVariant: ["tabular-nums"] },
  actionRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.sm },
  more: { width: hybridMetrics.heroButton, minHeight: hybridMetrics.heroButton, borderRadius: hybridMetrics.radius, alignItems: "center", justifyContent: "center", backgroundColor: palette.surfaceAlt },

  status: { color: palette.muted, ...hybridType.callout, textAlign: "center", paddingVertical: spacing.xl },
  nextCard: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, padding: spacing.lg, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface },
  nextCopy: { flex: 1, minWidth: 0, gap: 2 },
  nextMore: { width: 44, height: 44, marginTop: -spacing.xs, marginRight: -spacing.xs, borderRadius: hybridMetrics.radius, alignItems: "center", justifyContent: "center", backgroundColor: palette.surfaceAlt },
  nextTitle: { color: palette.muted, ...hybridType.label },
  nextValue: { color: palette.ink, fontSize: 24, lineHeight: 30, fontWeight: "700", fontVariant: ["tabular-nums"] },
  reason: { color: palette.muted, ...hybridType.footnote }
}));
