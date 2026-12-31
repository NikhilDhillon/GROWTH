import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { ChevronRight } from "lucide-react-native";

import { LineGraph } from "@/components/LineGraph";
import { Body, Label } from "@/components/Text";
import { addCalendarDays } from "@/domain/calendar";
import { normalizeBodyWeightLogs } from "@/services/body/bodyWeightService";
import { useFitnessStore } from "@/store/useFitnessStore";
import type { BodyWeightLog } from "@/types";
import { formatCompactDate, formatShortDate, todayIso } from "@/utils/date";
import { hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback, touchHitSlop } from "@/utils/touch";
import { bodyWeightFromStorageUnit, formatBodyWeight } from "@/utils/units";

const ranges = [
  { key: "month", label: "1M", name: "the last month", days: 30 },
  { key: "quarter", label: "3M", name: "the last 3 months", days: 90 },
  { key: "year", label: "1Y", name: "the last year", days: 365 },
  { key: "all", label: "All", name: "all time", days: null }
] as const;
type Range = (typeof ranges)[number]["key"];

/** Past weigh-ins listed before "Show all". */
const listPreview = 10;

/**
 * Iron's weigh-in page below the entry: the weight line over a chosen range, the change across
 * it, and every past weigh-in, newest first, each with its step from the one before.
 */
export function WeightHistory() {
  const { palette, styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: { checkInId?: number }) => void }>();
  const logs = useFitnessStore((state) => state.bodyWeightLogs);
  const unit = useFitnessStore((state) => state.bodyUnitPreferences?.weight) ?? "lb";
  const [range, setRange] = useState<Range>("quarter");
  const [showAll, setShowAll] = useState(false);
  const today = todayIso();
  const sorted = useMemo(() => normalizeBodyWeightLogs(logs ?? []).filter((log) => dateOf(log) <= today), [logs, today]);
  const selected = ranges.find((item) => item.key === range)!;
  const cutoff = selected.days === null ? "0001-01-01" : addCalendarDays(today, -selected.days + 1);
  const inRange = sorted.filter((log) => dateOf(log) >= cutoff);
  const newestFirst = [...sorted].reverse();
  const visible = showAll ? newestFirst : newestFirst.slice(0, listPreview);
  // Steps are taken between the weights as shown (to 0.1), so a row's change always matches the
  // numbers on screen and never reads −0.0.
  const shown = (log: BodyWeightLog) => Math.round(bodyWeightFromStorageUnit(log.weight, unit) * 10);
  const signed = (tenths: number) => `${tenths > 0 ? "+" : tenths < 0 ? "−" : "±"}${(Math.abs(tenths) / 10).toFixed(1)} ${unit}`;

  return (
    <View style={styles.root}>
      <View style={styles.section}>
        <View style={styles.header}>
          <Label style={styles.flex}>Trend</Label>
          <View style={styles.ranges} accessibilityRole="tablist">
            {ranges.map((item) => {
              const active = item.key === range;
              return (
                <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={`Show ${item.name}`} hitSlop={touchHitSlop}
                  onPress={() => setRange(item.key)} style={pressableFeedback([styles.range, active && styles.rangeActive])}>
                  <Label style={active ? styles.rangeTextActive : undefined}>{item.label}</Label>
                </Pressable>
              );
            })}
          </View>
        </View>
        <LineGraph
          points={inRange.map((log) => ({ key: `weight:${log.id}`, date: dateOf(log), label: formatShortDate(dateOf(log)), value: bodyWeightFromStorageUnit(log.weight, unit), details: [formatBodyWeight(log.weight, unit)] }))}
          suffix={` ${unit}`}
          tone="neutral"
          height={180}
          emptyMessage="Weigh in on a few days to draw your weight line."
        />
      </View>

      <View>
        <Label style={styles.listTitle}>Past weigh-ins</Label>
        {visible.length ? visible.map((log) => {
          const index = newestFirst.indexOf(log);
          const previous = newestFirst[index + 1];
          const step = previous ? shown(log) - shown(previous) : null;
          return (
            <Pressable key={log.id} accessibilityRole="button" accessibilityHint="Opens this check-in to edit or delete it"
              accessibilityLabel={`${formatShortDate(dateOf(log))}, ${formatBodyWeight(log.weight, unit)}${step !== null ? `, ${signed(step)} from the one before` : ""}`}
              onPress={() => navigation.navigate("BodyCheckIn", { checkInId: log.id })} style={pressableFeedback(styles.row)}>
              <Body style={[styles.date, styles.flex]}>{dateOf(log) === today ? "Today" : formatCompactDate(dateOf(log))}</Body>
              {step !== null ? <Body style={styles.detail}>{signed(step)}</Body> : null}
              <Body style={styles.weight}>{formatBodyWeight(log.weight, unit)}</Body>
              <ChevronRight size={18} color={palette.muted} strokeWidth={2.2} />
            </Pressable>
          );
        }) : <Body style={styles.detail}>No weigh-ins yet. Your first one starts the chart.</Body>}
        {newestFirst.length > listPreview ? (
          <Pressable accessibilityRole="button" onPress={() => setShowAll(!showAll)} style={pressableFeedback(styles.more)}>
            <Body style={styles.moreText}>{showAll ? "Show fewer" : `Show all ${newestFirst.length}`}</Body>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function dateOf(log: BodyWeightLog) {
  return log.logged_date ?? log.logged_at.slice(0, 10);
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  root: { gap: spacing.xl },
  section: { gap: spacing.md },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  ranges: { flexDirection: "row", gap: 4 },
  range: { minWidth: 40, minHeight: 32, paddingHorizontal: spacing.sm, alignItems: "center", justifyContent: "center", borderRadius: 4, ...fastTouchStyle },
  rangeActive: { backgroundColor: palette.surfaceAlt },
  rangeTextActive: { color: palette.ink },
  detail: { color: palette.muted, ...hybridType.footnote, fontVariant: ["tabular-nums"] },
  listTitle: { paddingBottom: spacing.xs },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md, borderBottomWidth: 1, borderBottomColor: palette.border, ...fastTouchStyle },
  date: { color: palette.ink, ...hybridType.body },
  weight: { color: palette.ink, ...hybridType.setValue, minWidth: 84, textAlign: "right" },
  more: { minHeight: 48, alignItems: "center", justifyContent: "center", ...fastTouchStyle },
  moreText: { color: palette.accent, fontWeight: "700" }
}));
