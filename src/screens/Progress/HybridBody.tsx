import { useNavigation } from "@react-navigation/native";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { SheetModal } from "@/components/SheetModal";
import { AnswerCard } from "@/components/AnswerCard";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { GroupedList, ListRow, SectionFooter, Section, SectionHeader } from "@/components/GroupedList";
import { PeriodChart, periodPosition, type PeriodPoint } from "@/components/PeriodChart";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { addCalendarDays } from "@/domain/calendar";
import { useReportContext } from "@/hooks/useReportContext";
import { TapeOverview } from "@/screens/BodyMeasurements/TapeOverview";
import { buildBodyMeasurementOverview, buildBodyMeasurementSeries, filterBodyMeasurementLogs, type MeasurementChannel } from "@/services/body/bodyMeasurementReport";
import { normalizeBodyWeightLogs } from "@/services/body/bodyWeightService";
import { weightAnswer } from "@/services/strength/answers";
import { useFitnessStore } from "@/store/useFitnessStore";
import type { BodyWeightLog } from "@/types";
import { useAfterDismiss } from "@/utils/afterDismiss";
import { bodyMeasurementDefinitions, circumferenceFromStorageUnit, formatCircumference, type BodyMeasurementKey } from "@/utils/bodyMeasurements";
import { chartRangeDays, isChartRange, type ChartRange } from "@/utils/chartRange";
import { formatCompactDate, formatWeekdayDate, formatWeekdayShort, todayIso } from "@/utils/date";
import { confirmDeletion } from "@/utils/deletion";
import { hybridMetrics, hybridType, ironNumberScaleCap } from "@/utils/ironTheme";
import { keyboardDismissProps } from "@/utils/keyboard";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { bodyWeightFromStorageUnit } from "@/utils/units";

const ranges: Array<{ key: ChartRange; label: string }> = [{ key: "month", label: "1M" }, { key: "quarter", label: "3M" }, { key: "half", label: "6M" }, { key: "year", label: "1Y" }, { key: "all", label: "All" }];
const known = (range: ChartRange, fallback: ChartRange) => ranges.some((item) => item.key === range) ? range : fallback;
const dateOf = (log: BodyWeightLog) => log.logged_date ?? log.logged_at.slice(0, 10);
const preview = 8;
type Navigation = { navigate: (route: string, params?: object) => void };

type WeightView = "each" | "trend" | "monthly";
type WeightContext = { range: ChartRange; trend: boolean; averages: boolean };
function validWeight(value: unknown): value is WeightContext {
  const item = value as WeightContext | null;
  return !!item && isChartRange(item.range) && typeof item.trend === "boolean" && typeof item.averages === "boolean";
}

/** Bodyweight on phones: which way it's going, then every weigh-in. */
export function HybridBodyweightScreen() {
  const { styles } = useStyles();
  const navigation = useNavigation<Navigation>();
  const logs = useFitnessStore((state) => state.bodyWeightLogs);
  const unit = useFitnessStore((state) => state.bodyUnitPreferences.weight);
  const deleteBodyWeightLog = useFitnessStore((state) => state.deleteBodyWeightLog);
  const account = useFitnessStore((state) => state.currentUser?.id);
  const context = useReportContext(account, "bodyweight", { range: "month", trend: false, averages: false } as WeightContext, validWeight);
  const range = known(context.value.range, "month");
  const view: WeightView = context.value.averages ? "monthly" : context.value.trend ? "trend" : "each";
  const [showAll, setShowAll] = useState(false);
  const [opened, setOpened] = useState<number | null>(null);
  const today = todayIso();
  const sorted = useMemo(() => normalizeBodyWeightLogs(logs).filter((log) => dateOf(log) <= today), [logs, today]);
  const days = chartRangeDays(range);
  const start = days === null ? sorted[0] ? dateOf(sorted[0]) : today : addCalendarDays(today, -days + 1);
  const inRange = sorted.filter((log) => dateOf(log) >= start);
  // Differences use the weights as shown, so a row always adds up.
  const tenths = (log: BodyWeightLog) => Math.round(bodyWeightFromStorageUnit(log.weight, unit) * 10);
  const signed = (value: number) => value === 0 ? "Same" : `${value > 0 ? "+" : "−"}${(Math.abs(value) / 10).toFixed(1)} ${unit}`;
  const latest = sorted.at(-1) ?? null;
  const first = inRange[0] ?? null;
  const change = inRange.length > 1 ? tenths(inRange.at(-1)!) - tenths(first!) : null;
  const average = inRange.length ? inRange.reduce((sum, log) => sum + bodyWeightFromStorageUnit(log.weight, unit), 0) / inRange.length : null;
  const points: PeriodPoint[] = inRange.map((log) => ({ label: formatCompactDate(dateOf(log)), value: bodyWeightFromStorageUnit(log.weight, unit), at: periodPosition(dateOf(log), start, today) }));
  const newest = [...sorted].reverse();
  const openLog = sorted.find((log) => log.id === opened);

  return (
    <Screen>
      <SegmentedControl accessibilityLabel="Period" value={range} onChange={(next) => context.update({ ...context.value, range: next })} options={ranges} />
      <AnswerCard question="Bodyweight" answer={weightAnswer({ change: change === null ? null : change / 10, unit, since: first ? formatCompactDate(dateOf(first)) : null, weighIns: inRange.length })}>
        {latest ? <View style={styles.bigRow} accessible accessibilityLabel={`Latest ${(tenths(latest) / 10).toFixed(1)} ${unit}, ${formatCompactDate(dateOf(latest))}`}>
          <Text maxFontSizeMultiplier={ironNumberScaleCap} style={styles.big}>{(tenths(latest) / 10).toFixed(1)}</Text>
          <Text style={styles.unit}>{`${unit} · ${dateOf(latest) === today ? "today" : formatCompactDate(dateOf(latest))}`}</Text>
        </View> : null}
        <PeriodChart current={view === "monthly" ? monthly(inRange, unit) : points} previous={view === "trend" ? straightLine(points) : []} formatValue={(value) => `${value.toFixed(1)} ${unit}`}
          empty={view === "monthly" ? "Needs weigh-ins in two different months." : "Weigh in on a few days to draw your line."}
          caption={view === "monthly" ? "The average of each month's weigh-ins." : view === "trend" ? "Dashed: the overall direction, without the day-to-day ups and downs." : `Average ${average === null ? "—" : average.toFixed(1)} ${unit} over ${inRange.length} ${inRange.length === 1 ? "weigh-in" : "weigh-ins"}.`} />
        <SegmentedControl accessibilityLabel="What the chart shows" value={view} onChange={(next) => context.update({ ...context.value, trend: next === "trend", averages: next === "monthly" })}
          options={[{ key: "each", label: "Weigh-ins" }, { key: "trend", label: "Trend" }, { key: "monthly", label: "Monthly" }]} />
      </AnswerCard>
      <Button label="Weigh in" variant="primary" size="lg" fullWidth onPress={() => navigation.navigate("BodyCheckIn")} />
      <Section>
        <SectionHeader title="Weigh-ins" />
        <GroupedList>
          {newest.length ? newest.slice(0, showAll ? undefined : preview).map((log, index) => {
            const before = newest[index + 1];
            return <ListRow key={log.id} title={dateOf(log) === today ? "Today" : formatWeekdayShort(dateOf(log))} subtitle={before ? `${signed(tenths(log) - tenths(before))}${tenths(log) === tenths(before) ? " as" : " from"} the one before` : "Your first"}
              value={`${(tenths(log) / 10).toFixed(1)} ${unit}`} valueTone="ink" onPress={() => setOpened(log.id)} />;
          }) : <ListRow title="No weigh-ins yet" subtitle="Weigh in the same way each time, such as in the morning." />}
          {newest.length > preview ? <ListRow title={showAll ? "Show fewer" : `Show all ${newest.length}`} tone="accent" onPress={() => setShowAll(!showAll)} /> : null}
        </GroupedList>
      </Section>
      {context.error ? <Text style={styles.note}>{context.error}</Text> : null}
      <CheckInSheet id={opened} title={openLog ? `${(tenths(openLog) / 10).toFixed(1)} ${unit}` : "Weigh-in"} date={openLog ? dateOf(openLog) : null} onClose={() => setOpened(null)} onEdit={(id) => navigation.navigate("BodyCheckIn", { checkInId: id })}
        deleteLabel="Delete this weigh-in" deleteMessage="Scores for bodyweight exercises that used it may change. Tape measurements from that day stay." onDelete={deleteBodyWeightLog} />
    </Screen>
  );
}

function monthly(logs: BodyWeightLog[], unit: "lb" | "kg"): PeriodPoint[] {
  const months = new Map<string, number[]>();
  for (const log of logs) months.set(dateOf(log).slice(0, 7), [...months.get(dateOf(log).slice(0, 7)) ?? [], bodyWeightFromStorageUnit(log.weight, unit)]);
  return [...months].map(([month, values]) => ({ label: new Date(`${month}-01T12:00:00Z`).toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" }), value: values.reduce((sum, value) => sum + value, 0) / values.length }));
}

/** The least-squares line through the weigh-ins, as its two ends. */
function straightLine(points: PeriodPoint[]): PeriodPoint[] {
  if (points.length < 3) return [];
  const at = points.map((point) => point.at ?? 0), meanX = at.reduce((a, b) => a + b, 0) / at.length, meanY = points.reduce((sum, point) => sum + point.value, 0) / points.length;
  const spread = at.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
  if (!spread) return [];
  const slope = points.reduce((sum, point, index) => sum + (at[index] - meanX) * (point.value - meanY), 0) / spread;
  return [at[0], at[at.length - 1]].map((x) => ({ label: "Trend", value: meanY + slope * (x - meanX), at: x }));
}

type TapeContext = { range: ChartRange; trend: boolean };
function validTape(value: unknown): value is TapeContext {
  const item = value as TapeContext | null;
  return !!item && isChartRange(item.range) && typeof item.trend === "boolean";
}
const sideName: Record<MeasurementChannel, string> = { left: "Left", right: "Right", average: "Average", single: "One side", scalar: "Measured" };

/** Tape on phones: the body map and its numbers, a chart per body part, then each day measured. */
export function HybridTapeScreen() {
  const { styles } = useStyles();
  const navigation = useNavigation<Navigation>();
  const allLogs = useFitnessStore((state) => state.bodyMeasurementLogs);
  const preferences = useFitnessStore((state) => state.bodyUnitPreferences);
  const deleteBodyMeasurementLog = useFitnessStore((state) => state.deleteBodyMeasurementLog);
  const account = useFitnessStore((state) => state.currentUser?.id);
  const context = useReportContext(account, "tape-overview", { range: "year", trend: false } as TapeContext, validTape);
  const range = known(context.value.range, "year");
  const setRange = (next: ChartRange) => context.update({ ...context.value, range: next });
  const [part, setPart] = useState<{ key: BodyMeasurementKey; channel: MeasurementChannel } | null>(null);
  const [opened, setOpened] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const unit = preferences.circumference;
  const logs = useMemo(() => filterBodyMeasurementLogs(allLogs.filter((log) => Object.keys(log.measurements).length > 0), "all"), [allLogs]);
  const overview = useMemo(() => buildBodyMeasurementOverview(logs, range), [logs, range]);
  const series = part ? buildBodyMeasurementSeries(logs, part.key) : [];
  const active = series.find((item) => item.channel === part?.channel) ?? series[0];
  const today = todayIso();
  const days = chartRangeDays(range);
  const start = days === null ? active?.start.date ?? today : addCalendarDays(today, -days + 1);
  const partName = bodyMeasurementDefinitions.find((item) => item.key === part?.key)?.label ?? "Body part";
  const shown = active?.points.filter((point) => point.date >= start) ?? [];
  const change = active ? circumferenceFromStorageUnit(active.changeFromStartCm, unit) : 0;
  const newest = [...logs].reverse();
  const openLog = logs.find((log) => log.id === opened);

  return (
    <Screen>
      {logs.length ? <>
        <SegmentedControl accessibilityLabel="Period" value={range} onChange={setRange} options={ranges} />
        <View style={styles.card}><TapeOverview overview={overview} figure={preferences.figure} unit={unit} onOpen={(key, channel) => setPart({ key, channel })} /></View>
        <SectionFooter>Each change runs from the first to the last time you measured that part in this period.</SectionFooter>
      </> : <GroupedList><ListRow title="No tape measurements yet" subtitle="Measure one part or all of them. Do it again in a few weeks to see what changed." /></GroupedList>}
      <Button label="Add measurements" variant="primary" size="lg" fullWidth onPress={() => navigation.navigate("BodyCheckIn")} />
      {newest.length ? <Section>
        <SectionHeader title="Days you measured" />
        <GroupedList>
          {newest.slice(0, showAll ? undefined : preview).map((log) => <ListRow key={log.id} title={formatWeekdayShort(log.logged_date)} subtitle={tapeLine(log.measurements, unit)} onPress={() => setOpened(log.id)} />)}
          {newest.length > preview ? <ListRow title={showAll ? "Show fewer" : `Show all ${newest.length}`} tone="accent" onPress={() => setShowAll(!showAll)} /> : null}
        </GroupedList>
      </Section> : null}
      {context.error ? <Text style={styles.note}>{context.error}</Text> : null}

      <SheetModal transparent visible={part !== null} animationType="none" statusBarTranslucent onRequestClose={() => setPart(null)}>
        {part ? <BottomSheet title={partName} onClose={() => setPart(null)}>
          <ScrollView {...keyboardDismissProps} style={styles.scroll} contentContainerStyle={styles.sheet} showsVerticalScrollIndicator={false}>
            {series.length > 1 ? <SegmentedControl accessibilityLabel="Side" value={active?.channel ?? "average"} onChange={(channel) => setPart({ ...part, channel })} options={series.map((item) => ({ key: item.channel, label: sideName[item.channel] }))} /> : null}
            <SegmentedControl accessibilityLabel="Period" value={range} onChange={setRange} options={ranges} />
            <View style={styles.card}>
              <PeriodChart current={shown.map((point) => ({ label: formatCompactDate(point.date), value: circumferenceFromStorageUnit(point.valueCm, unit), at: periodPosition(point.date, start, today) }))} previous={[]}
                formatValue={(value) => `${value.toFixed(1)} ${unit}`} empty={shown.length ? `${circumferenceFromStorageUnit(shown[0].valueCm, unit).toFixed(1)} ${unit} on ${formatCompactDate(shown[0].date)}. Measure again to draw a line.` : "Not measured in this period. Pick a longer one."}
                caption={active ? `${Math.abs(change) < 0.05 ? "No change" : `${change > 0 ? "Up" : "Down"} ${Math.abs(change).toFixed(1)} ${unit}`} since you first measured it, ${formatCompactDate(active.start.date)}.` : ""} />
            </View>
          </ScrollView>
        </BottomSheet> : null}
      </SheetModal>
      <CheckInSheet id={opened} title="Tape measurements" date={openLog?.logged_date ?? null} onClose={() => setOpened(null)} onEdit={(id) => navigation.navigate("BodyCheckIn", { checkInId: id })}
        rows={openLog ? tapeRows(openLog.measurements, unit) : []} note={openLog?.notes ?? null}
        deleteLabel="Delete these measurements" deleteMessage="That day's tape numbers and note are removed. A weigh-in from the same day stays." onDelete={deleteBodyMeasurementLog} />
    </Screen>
  );
}

type Measurements = ReturnType<typeof useFitnessStore.getState>["bodyMeasurementLogs"][number]["measurements"];
function tapeRows(measurements: Measurements, unit: "in" | "cm") {
  return bodyMeasurementDefinitions.flatMap((definition) => {
    const value = measurements[definition.key];
    if (value === undefined || value === null) return [];
    const text = typeof value === "number" ? formatCircumference(value, unit) : value.mode === "single" ? formatCircumference(value.value, unit)
      : [value.left !== undefined ? `L ${formatCircumference(value.left, unit)}` : null, value.right !== undefined ? `R ${formatCircumference(value.right, unit)}` : null].filter(Boolean).join(" · ");
    return [{ label: definition.label, value: text }];
  });
}
function tapeLine(measurements: Measurements, unit: "in" | "cm") {
  const rows = tapeRows(measurements, unit);
  return rows.length ? `${rows.slice(0, 2).map((row) => `${row.label} ${row.value}`).join(" · ")}${rows.length > 2 ? ` · ${rows.length - 2} more` : ""}` : null;
}

/** One day's entry: what was recorded, then edit or delete. */
function CheckInSheet({ id, title, date, rows = [], note, onClose, onEdit, onDelete, deleteLabel, deleteMessage }: {
  id: number | null; title: string; date: string | null; rows?: Array<{ label: string; value: string }>; note?: string | null;
  onClose: () => void; onEdit: (id: number) => void; onDelete: (id: number) => Promise<void>; deleteLabel: string; deleteMessage: string;
}) {
  const { styles } = useStyles();
  const { after, onDismiss } = useAfterDismiss();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setBusy(false); setError(null); }, [id]);
  async function remove() {
    if (id === null || busy || !await confirmDeletion({ title: `${deleteLabel}?`, message: deleteMessage })) return;
    setBusy(true);
    setError(null);
    try { await onDelete(id); onClose(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "It's still here: deleting didn't work. Try again."); setBusy(false); }
  }
  return (
    <SheetModal transparent visible={id !== null} animationType="none" statusBarTranslucent onRequestClose={() => { if (!busy) onClose(); }} onDismiss={onDismiss}>
      {id !== null ? <BottomSheet title={title} eyebrow={date ? formatWeekdayDate(date) : undefined} disabled={busy} onClose={onClose}>
        <ScrollView {...keyboardDismissProps} style={styles.scroll} contentContainerStyle={styles.sheet}>
          {rows.length || note ? <GroupedList>{[...rows.map((row) => <ListRow key={row.label} title={row.label} value={row.value} valueTone="ink" />), ...(note ? [<ListRow key="note" title="Note" subtitle={note} />] : [])]}</GroupedList> : null}
          <GroupedList>
            <ListRow title="Edit this check-in" tone="accent" onPress={() => { after(() => onEdit(id)); onClose(); }} />
            <ListRow title={busy ? "Deleting…" : deleteLabel} tone="danger" disabled={busy} onPress={() => void remove()} />
          </GroupedList>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </ScrollView>
      </BottomSheet> : null}
    </SheetModal>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg },
  bigRow: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: spacing.sm },
  big: { color: palette.ink, ...hybridType.record },
  unit: { color: palette.muted, ...hybridType.callout },
  note: { color: palette.muted, ...hybridType.footnote },
  error: { color: palette.danger, ...hybridType.callout },
  scroll: { flexShrink: 1 },
  sheet: { gap: spacing.md, paddingBottom: spacing.sm }
}));
