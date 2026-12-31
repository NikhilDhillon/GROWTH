import { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";

import { AnswerCard } from "@/components/AnswerCard";
import { ChoiceList, GroupedList, ListRow, SectionFooter, Section, SectionHeader } from "@/components/GroupedList";
import { PeriodChart, periodPosition } from "@/components/PeriodChart";
import { Screen } from "@/components/Screen";
import { SearchableExercisePicker } from "@/components/SearchableExercisePicker";
import { FilterChips } from "@/components/SearchField";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useReportContext } from "@/hooks/useReportContext";
import { calculateBulkAnalytics } from "@/services/analytics/bulkAnalyticsService";
import { exerciseGrowthReport, pointContextKey } from "@/services/analytics/growthReport";
import { compareAnswer } from "@/services/strength/answers";
import { useFitnessStore } from "@/store/useFitnessStore";
import type { BulkAnalyticsRange, BulkAnalyticsScope, MuscleGroup } from "@/types";
import { formatCompactDate, todayIso } from "@/utils/date";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { muscles, spacing } from "@/utils/theme";
import { bodyWeightFromStorageUnit } from "@/utils/units";

const ranges: Array<{ key: BulkAnalyticsRange; label: string }> = [{ key: "7d", label: "7D" }, { key: "14d", label: "14D" }, { key: "30d", label: "30D" }, { key: "60d", label: "60D" }, { key: "90d", label: "90D" }, { key: "all", label: "All" }];
type Scope = "overall" | "muscle" | "exercise";
const scopes: Array<{ key: Scope; label: string }> = [{ key: "overall", label: "All lifts" }, { key: "muscle", label: "Muscle" }, { key: "exercise", label: "One lift" }];
type Context = { range: BulkAnalyticsRange; scopeKind: Scope; muscleGroup: MuscleGroup; exerciseId: number; comparisonKey: string };
const defaults: Context = { range: "30d", scopeKind: "overall", muscleGroup: "Chest", exerciseId: 0, comparisonKey: "" };
function valid(value: unknown): value is Context {
  const item = value as Context | null;
  return !!item && ranges.some((range) => range.key === item.range) && scopes.some((scope) => scope.key === item.scopeKind) && muscles.includes(item.muscleGroup)
    && Number.isSafeInteger(item.exerciseId) && typeof item.comparisonKey === "string";
}
const percent = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : Math.abs(value) < 0.05 ? "Same" : `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}%`;

/** Strength and bodyweight side by side: is the strength going up faster than the scale? */
export function HybridCompareScreen({ initial }: { initial?: Partial<Omit<Context, "range">> & { range?: string } }) {
  const { styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const exercises = useFitnessStore((state) => state.exercises);
  const bodyWeightLogs = useFitnessStore((state) => state.bodyWeightLogs);
  const unit = useFitnessStore((state) => state.bodyUnitPreferences.weight);
  const exercisePoints = useFitnessStore((state) => state.exercisePoints);
  const musclePoints = useFitnessStore((state) => state.musclePoints);
  const account = useFitnessStore((state) => state.currentUser?.id);
  const profiles = useFitnessStore((state) => state.machineProfiles);
  const context = useReportContext(account, "comparison", defaults, valid);
  const { range, scopeKind, muscleGroup, exerciseId, comparisonKey } = context.value;
  useEffect(() => {
    if (!initial || !(["range", "scopeKind", "muscleGroup", "exerciseId", "comparisonKey"] as const).some((key) => initial[key] !== undefined)) return;
    const next = { ...context.value, ...initial, ...(initial.exerciseId !== undefined && initial.comparisonKey === undefined ? { comparisonKey: "" } : {}),
      range: ranges.some((item) => item.key === initial.range) ? initial.range as BulkAnalyticsRange : context.value.range };
    const picked = { range: next.range, scopeKind: next.scopeKind, muscleGroup: next.muscleGroup, exerciseId: next.exerciseId, comparisonKey: next.comparisonKey };
    if (valid(picked)) context.update(picked);
  }, [initial?.range, initial?.scopeKind, initial?.muscleGroup, initial?.exerciseId, initial?.comparisonKey]);

  const today = todayIso();
  const logged = useMemo(() => { const ids = new Set(exercisePoints.map((point) => point.exerciseId)); return exercises.filter((exercise) => ids.has(exercise.id)); }, [exercises, exercisePoints]);
  const exercise = logged.find((item) => item.id === exerciseId) ?? logged[0];
  const usualKey = exercise ? exerciseGrowthReport(exercisePoints, exercise.id, undefined, today).comparisonKey ?? "" : "";
  const contextKey = exercise?.id === exerciseId && comparisonKey ? comparisonKey : usualKey;
  const scope: BulkAnalyticsScope | null = scopeKind === "overall" ? { scope: "overall" } : scopeKind === "muscle" ? { scope: "muscle", muscleGroup } : exercise ? { scope: "exercise", exerciseId: exercise.id, comparisonKey: contextKey || undefined } : null;
  const contexts = [...new Map(exercisePoints.filter((point) => point.exerciseId === exercise?.id && point.comparability !== "self_context" && point.date <= today).map((point) => [pointContextKey(point), point])).entries()];
  const result = useMemo(() => scope ? calculateBulkAnalytics({ ...scope, range, bodyWeightLogs, exercisePoints, musclePoints }) : null,
    [bodyWeightLogs, exercisePoints, musclePoints, range, scopeKind, muscleGroup, exercise?.id, contextKey]);
  const start = result?.trend[0]?.date ?? today, end = result?.periodEnd ?? today;
  const from = range === "all" ? start : result?.periodStart ?? start;
  const line = (pick: (point: NonNullable<typeof result>["trend"][number]) => number | null) => (result?.trend ?? []).flatMap((point) => {
    const value = pick(point);
    return value === null ? [] : [{ label: formatCompactDate(point.date), value, at: periodPosition(point.date, from, end) }];
  });
  const waiting = [...new Set([...(result?.coverage.missing ?? []), ...(result?.coverage.stale ?? [])])];
  const relative = line((point) => point.relativeStrength);

  return (
    <Screen>
      <SegmentedControl accessibilityLabel="Period" value={range} onChange={(next) => context.update({ ...context.value, range: next })} options={ranges} />
      <SegmentedControl accessibilityLabel="What to compare" value={scopeKind} onChange={(next) => context.update({ ...context.value, scopeKind: next })} options={scopes} />
      {scopeKind === "muscle" ? <FilterChips label="Muscle" options={muscles} value={muscleGroup} onChange={(next) => context.update({ ...context.value, muscleGroup: next })} /> : null}
      <AnswerCard question="Is my strength outpacing my weight?" answer={compareAnswer({ strength: result?.strengthChangePercent ?? null, bodyweight: result?.bodyweightChangePercent ?? null, hasStrength: result?.currentStrength != null, hasBodyweight: result?.currentBodyweight != null })}>
        <View style={styles.stats}>
          <Stat value={percent(result?.strengthChangePercent)} label="Points" />
          <Stat value={percent(result?.bodyweightChangePercent)} label="Bodyweight" />
          {scopeKind === "exercise" ? <Stat value={percent(result?.relativeStrengthChangePercent)} label="Per bodyweight" /> : null}
        </View>
        {result && range !== "all" ? <Text style={styles.note}>{`${formatCompactDate(result.periodStart)} – ${formatCompactDate(result.periodEnd)} against ${formatCompactDate(result.previousPeriodStart)} – ${formatCompactDate(result.previousPeriodEnd)}.`}</Text> : null}
      </AnswerCard>
      {waiting.length ? <Section>
        <SectionHeader title="Train these to compare" />
        <GroupedList>{waiting.slice(0, 6).map((name) => <ListRow key={name} title={name} subtitle={result?.coverage.missing.includes(name) ? "No sessions yet in this period" : "Not trained in the last 30 days"} />)}</GroupedList>
        <SectionFooter>{`${waiting.length > 6 ? `And ${waiting.length - 6} more. ` : ""}Every lift in the comparison needs a recent session, or one missing lift would skew it.`}</SectionFooter>
      </Section> : null}
      {result?.currentBodyweight == null ? <GroupedList><ListRow title="Weigh in" subtitle="Add your bodyweight to compare." tone="accent" onPress={() => navigation.navigate("BodyCheckIn")} /></GroupedList> : null}

      {scopeKind === "exercise" ? <Section>
        <SectionHeader title="Lift" />
        {logged.length ? <SearchableExercisePicker exercises={logged} selectedId={exercise?.id} onSelect={(id) => context.update({ ...context.value, exerciseId: id, comparisonKey: exerciseGrowthReport(exercisePoints, id, undefined, today).comparisonKey ?? "" })} />
          : <GroupedList><ListRow title="No lifts logged yet" /></GroupedList>}
        {contexts.length > 1 ? <ChoiceList label="Machine or weights" value={contextKey} onChange={(key) => context.update({ ...context.value, exerciseId: exercise!.id, comparisonKey: key })}
          options={contexts.map(([key, point]) => ({ key, label: point.machineProfileId ? profiles.find((profile) => profile.id === point.machineProfileId)?.label ?? "A machine you removed" : key.endsWith(":machine:untagged") ? "No machine chosen" : "Free weights or bodyweight" }))} /> : null}
      </Section> : null}

      <SectionHeader title="Points" />
      <View style={styles.card}><PeriodChart current={line((point) => point.absoluteStrength)} previous={[]} formatValue={(value) => `${value.toFixed(1)} points`} caption="Each lift's first session is 100." empty="Not enough recent sessions to draw this." /></View>
      <SectionHeader title="Bodyweight" />
      <View style={styles.card}><PeriodChart current={line((point) => point.bodyweight === null ? null : bodyWeightFromStorageUnit(point.bodyweight, unit))} previous={[]} formatValue={(value) => `${value.toFixed(1)} ${unit}`} caption="Your weight on the days you trained, from a weigh-in up to 14 days before." empty="Weigh in on a few days to draw this." /></View>
      {scopeKind === "exercise" ? <>
        <SectionHeader title="Strength per bodyweight" />
        <View style={styles.card}><PeriodChart current={relative} previous={[]} formatValue={(value) => `${value.toFixed(2)} × bodyweight`} caption="Estimated max divided by bodyweight. 1.50 means one and a half times what you weigh." empty="Needs a weigh-in within 14 days before each session." /></View>
      </> : null}
      {context.error ? <Text style={styles.note}>{context.error}</Text> : null}
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const { styles } = useStyles();
  return <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value === "—" ? "not enough data" : value}`}><Text style={styles.statValue}>{value}</Text><Text style={styles.note}>{label}</Text></View>;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg },
  stats: { flexDirection: "row", gap: spacing.md },
  stat: { flex: 1, gap: 2 },
  statValue: { color: palette.ink, fontSize: 22, lineHeight: 28, fontWeight: "700", fontVariant: ["tabular-nums"] },
  note: { color: palette.muted, ...hybridType.footnote }
}));
