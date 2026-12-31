import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { AnswerCard } from "@/components/AnswerCard";
import { GroupedList, ListRow, SectionHeader } from "@/components/GroupedList";
import { PeriodChart, periodPosition } from "@/components/PeriodChart";
import { PlateGlyph } from "@/components/PlateGlyph";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Sparkline } from "@/components/Sparkline";
import { NutritionRow } from "@/screens/Nutrition/NutritionRow";
import { consistency, liftChanges, periodSeries, periodWindow, pointsChangePercent, recordsBetween, sessionCount, type PeriodDays } from "@/screens/Progress/hybridProgressData";
import { progressAnswer } from "@/services/strength/answers";
import { useFitnessStore } from "@/store/useFitnessStore";
import { formatCompactDate, formatWeekdayShort, todayIso } from "@/utils/date";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { formatBodyWeight, weightFromStorageUnit } from "@/utils/units";

const periods: Array<{ key: `${PeriodDays}`; label: string }> = [{ key: "7", label: "7 days" }, { key: "30", label: "30 days" }, { key: "365", label: "365 days" }];
const periodNames: Record<PeriodDays, "week" | "month" | "year"> = { 7: "week", 30: "month", 365: "year" };

/**
 * Progress on phones (the Hybrid's 5.6): one page. A 7/30/365-day answer to "Am I getting stronger?"
 * with its chart, then Lifts, Records, Consistency, Body and Nutrition. Rows push the detail pages.
 */
export function HybridProgress() {
  const { styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const points = useFitnessStore((state) => state.exercisePoints) ?? [];
  const allSessions = useFitnessStore((state) => state.sessions) ?? [];
  const unit = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const bodyLogs = useFitnessStore((state) => state.bodyWeightLogs) ?? [];
  const bodyUnit = useFitnessStore((state) => state.bodyUnitPreferences?.weight) ?? "lb";
  const [period, setPeriod] = useState<PeriodDays>(30);
  const today = todayIso();
  const window = useMemo(() => periodWindow(period, today), [period, today]);
  const lifts = useMemo(() => liftChanges(points, window), [points, window]);
  const records = useMemo(() => recordsBetween(points, window.start, window.end), [points, window]);
  const series = useMemo(() => periodSeries(points, window), [points, window]);
  const sessions = sessionCount(points, window.start, window.end);
  const change = pointsChangePercent(points, window);
  const answer = progressAnswer({ lifts: lifts.filter((lift) => lift.change !== null).map((lift) => ({ name: lift.name, change: lift.change! })), pointsChangePercent: change, sessions, period: periodNames[period] });
  // Every day trained counts here, including lifts too short or too new to score.
  const trainedDates = [...new Set(allSessions.map((session) => session.workout_date).filter((date) => date <= today))];
  const habit = consistency(trainedDates, today, period);
  const daysTrained = trainedDates.filter((date) => date >= window.start && date <= window.end).length;
  const display = (value: number) => Math.round(weightFromStorageUnit(value, unit));
  const label = (date: string) => date === today ? "today" : period === 7 ? formatWeekdayShort(date) : formatCompactDate(date);

  const weights = bodyLogs.filter((log): log is typeof log & { logged_date: string } => !!log.logged_date && log.logged_date <= today).sort((a, b) => a.logged_date.localeCompare(b.logged_date));
  const latestWeight = weights.at(-1);
  const weightThen = [...weights].reverse().find((log) => log.logged_date < window.start);
  const weightChange = latestWeight && weightThen ? latestWeight.weight - weightThen.weight : null;

  return (
    <Screen>
      <SegmentedControl options={periods} value={`${period}` as `${PeriodDays}`} onChange={(key) => setPeriod(Number(key) as PeriodDays)} accessibilityLabel="Period" />
      <AnswerCard question="Am I getting stronger?" answer={answer}>
        <PeriodChart current={series.current.map((item) => ({ label: label(item.date), value: item.value, at: periodPosition(item.date, window.start, window.end) }))} previous={series.previous.map((item) => ({ label: label(item.date), value: item.value, at: periodPosition(item.date, window.previousStart, window.previousEnd) }))}
          caption={`Points: each lift's first session is 100. Dashed: the ${period} days before.`} formatValue={(value) => `${value.toFixed(1)} points`} />
      </AnswerCard>

      <SectionHeader title="Lifts" action="See all" actionLabel="See every lift" onAction={() => navigation.navigate("ProgressDetail", { tab: "strength" })} />
      {lifts.length ? (
        <GroupedList>
          {lifts.map((lift) => (
            <ListRow key={lift.exerciseId} title={lift.name} subtitle={`Est. max ${display(lift.e1RM)} ${unit}`}
              trailing={<View style={styles.liftTrail}><Sparkline values={lift.values} />{lift.change !== null ? <ChangeText raw={weightFromStorageUnit(lift.change, unit)} /> : null}</View>}
              accessibilityLabel={`${lift.name}, estimated one rep max ${display(lift.e1RM)} ${unit}${lift.change !== null ? `, ${lift.change >= 0 ? "up" : "down"} ${Math.abs(Math.round(weightFromStorageUnit(lift.change, unit)))}` : ""}`}
              onPress={() => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId: lift.exerciseId })} />
          ))}
        </GroupedList>
      ) : <GroupedList>{daysTrained
        ? <ListRow title="Nothing to compare yet" subtitle="A built-in exercise shows here once you do two sets of it in a session." />
        : <ListRow title="No lifts logged in this period" subtitle="Pick a longer period, or see all your lifts." />}</GroupedList>}

      <SectionHeader title="Records" action="See all" actionLabel="See all records" onAction={() => navigation.navigate("Records")} />
      <GroupedList>
        {records.length ? records.slice(0, 3).map((record) => (
          <ListRow key={record.sessionId} title={record.name} subtitle={`Est. max ${display(record.e1RM)} ${unit} · ${label(record.date)}`}
            leading={<PlateGlyph />} value={record.gain !== null ? `+${Math.max(1, Math.round(weightFromStorageUnit(record.gain, unit)))} ${unit}` : null} valueTone="accent"
            onPress={() => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId: record.exerciseId })} />
        )) : <ListRow title={`No records in the last ${period} days`} subtitle="Beat your best on any lift and it shows here." />}
      </GroupedList>

      <SectionHeader title="Consistency" />
      <View style={styles.statsCard}>
        <Stat value={String(habit.streakWeeks)} label={habit.streakWeeks === 1 ? "week in a row" : "weeks in a row"} />
        <Stat value={habit.perWeek.toFixed(1)} label="days a week" />
        <Stat value={String(daysTrained)} label={`${daysTrained === 1 ? "day" : "days"} trained`} />
      </View>

      <SectionHeader title="Body" />
      <GroupedList>
        <ListRow title="Bodyweight" subtitle={latestWeight ? `${formatBodyWeight(latestWeight.weight, bodyUnit)} · ${label(latestWeight.logged_date)}` : "No weigh-ins yet"}
          value={weightChange !== null ? `${weightChange >= 0 ? "+" : "−"}${formatBodyWeight(Math.abs(weightChange), bodyUnit)}` : null}
          onPress={() => navigation.navigate("Bodyweight")} />
        <ListRow title="Tape and body map" subtitle="What grew and what shrank" onPress={() => navigation.navigate("ProgressDetail", { tab: "body" })} />
        <ListRow title="Strength and bodyweight" subtitle="Whether you're gaining faster than your weight" onPress={() => navigation.navigate("ProgressDetail", { tab: "bulk" })} />
      </GroupedList>

      <SectionHeader title="Nutrition" action="Trends" onAction={() => navigation.navigate("ProgressDetail", { tab: "nutrition" })} />
      <GroupedList><NutritionRow inList /></GroupedList>
    </Screen>
  );
}

function ChangeText({ raw }: { raw: number }) {
  const { palette, styles } = useStyles();
  const rounded = Math.round(raw);
  return <Text numberOfLines={1} style={[styles.changeText, { color: rounded > 0 ? palette.accent : palette.muted }]}>{rounded ? `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}` : "Same"}</Text>;
}

function Stat({ value, label }: { value: string; label: string }) {
  const { styles } = useStyles();
  return <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  liftTrail: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  changeText: { minWidth: 44, textAlign: "right", ...hybridType.callout, fontWeight: "600", fontVariant: ["tabular-nums"] },
  statsCard: { flexDirection: "row", backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, paddingHorizontal: spacing.lg },
  stat: { flex: 1, gap: 2, paddingVertical: spacing.md },
  statValue: { color: palette.ink, fontSize: 20, lineHeight: 25, fontWeight: "700", fontVariant: ["tabular-nums"] },
  statLabel: { color: palette.muted, ...hybridType.footnote }
}));
