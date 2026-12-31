import { useNavigation } from "@react-navigation/native";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { AnswerCard } from "@/components/AnswerCard";
import { ExerciseHistoryList } from "@/components/ExerciseHistoryList";
import { ChoiceList, GroupedList, ListRow, SectionFooter, Section, SectionHeader } from "@/components/GroupedList";
import { PeriodChart, periodPosition } from "@/components/PeriodChart";
import { PlateGlyph } from "@/components/PlateGlyph";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { getExerciseLoadType } from "@/constants/exercises";
import { addCalendarDays, isCalendarDate } from "@/domain/calendar";
import { useReportContext } from "@/hooks/useReportContext";
import { EntrySheet } from "@/screens/Logs/EntrySheet";
import { setsLine, shortLoad } from "@/screens/Logs/historyModel";
import { repMaxCounts, repMaxes } from "@/screens/Progress/hybridProgressData";
import { exerciseGrowthReport, pointContextKey } from "@/services/analytics/growthReport";
import { liftAnswer } from "@/services/strength/answers";
import { buildExerciseScoreReport } from "@/services/strength/strengthService";
import { useFitnessStore } from "@/store/useFitnessStore";
import { chartRangeDays, chartRangeLabel, isChartRange, type ChartRange } from "@/utils/chartRange";
import { hasStrengthScore } from "@/services/workouts/customExercises";
import { formatCompactDate, formatWeekdayShort, todayIso } from "@/utils/date";
import { hybridMetrics, hybridType, ironNumberScaleCap } from "@/utils/ironTheme";
import { buildPreviousLogs } from "@/utils/logs";
import { annotateSessionProgress } from "@/utils/sessionDisplay";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { weightFromStorageUnit } from "@/utils/units";

type Metric = "e1rm" | "points" | "volume";
type Preferences = { exerciseId: number; comparisonKey: string; range: ChartRange; view: "progress" | "comparison"; averages: boolean };
const defaults: Preferences = { exerciseId: 0, comparisonKey: "", range: "quarter", view: "progress", averages: false };
function valid(value: unknown): value is Preferences {
  const item = value as Preferences | null;
  return !!item && Number.isSafeInteger(item.exerciseId) && typeof item.comparisonKey === "string" && isChartRange(item.range)
    && ["progress", "comparison"].includes(item.view) && typeof item.averages === "boolean";
}
const ranges: Array<{ key: ChartRange; label: string }> = [{ key: "month", label: "1M" }, { key: "quarter", label: "3M" }, { key: "half", label: "6M" }, { key: "year", label: "1Y" }, { key: "all", label: "All" }];
const metrics: Array<{ key: Metric; label: string }> = [{ key: "e1rm", label: "Est. max" }, { key: "volume", label: "Volume" }, { key: "points", label: "Points" }];
const metricNote: Record<Metric, string> = { e1rm: "", volume: "Weight times reps, added up for each session. ", points: "Your first session is 100. " };
const firstSessions = 6;

/** Every lift you've logged, to pick one. */
export function LiftListScreen() {
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void; setParams: (params: object) => void }>();
  return <Screen><ExerciseHistoryList onOpen={(exerciseId) => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId })} /></Screen>;
}

/** One lift on phones: is it going up, over which period, and the sessions that say so. */
export function HybridLiftScreen({ exerciseId, initialRange, initialComparisonKey, onCompare }: {
  exerciseId: number;
  initialRange?: string;
  initialComparisonKey?: string;
  onCompare: (context: { exerciseId: number; comparisonKey: string }) => void;
}) {
  const { palette, styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const exercises = useFitnessStore((state) => state.exercises);
  const sessions = useFitnessStore((state) => state.sessions);
  const sets = useFitnessStore((state) => state.sets);
  const points = useFitnessStore((state) => state.exercisePoints);
  const weights = useFitnessStore((state) => state.bodyWeightLogs);
  const profiles = useFitnessStore((state) => state.machineProfiles);
  const account = useFitnessStore((state) => state.currentUser?.id);
  const unit = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const preferences = useReportContext(account, "strength", defaults, valid);
  const [comparisonKey, setComparisonKey] = useState(initialComparisonKey ?? "");
  const [metric, setMetric] = useState<Metric>("e1rm");
  const [allSessions, setAllSessions] = useState(false);
  const [openEntry, setOpenEntry] = useState<number | null>(null);
  useEffect(() => { setComparisonKey(initialComparisonKey ?? ""); setAllSessions(false); }, [exerciseId, initialComparisonKey]);
  useEffect(() => { if (isChartRange(initialRange)) preferences.update({ ...preferences.value, range: initialRange }); }, [initialRange]);

  const asOf = todayIso();
  const exercise = exercises.find((item) => item.id === exerciseId);
  const loadType = getExerciseLoadType(exercise ?? "");
  const range = ranges.some((item) => item.key === preferences.value.range) ? preferences.value.range : "quarter";
  // Links saved before untagged machine entries shared one history named a single entry; open the usual one instead.
  const report = exerciseGrowthReport(points, exerciseId, comparisonKey.includes(":unknown-machine:") ? "" : comparisonKey, asOf);
  const rangeDays = chartRangeDays(range);
  const cutoff = rangeDays === null ? "0001-01-01" : addCalendarDays(asOf, -(rangeDays - 1));
  const ranged = report.points.filter((point) => point.date >= cutoff);
  const before = rangeDays === null ? [] : report.points.filter((point) => point.date >= addCalendarDays(cutoff, -rangeDays) && point.date < cutoff);
  const scored = new Set(report.points.map((point) => point.sessionId));
  const known = sessions.filter((session) => isCalendarDate(session.workout_date) && session.workout_date <= asOf);
  const knownById = new Map(known.map((session) => [session.id, session]));
  const allLogs = buildPreviousLogs({ exerciseId, exercises, sessions: known, sets: sets.filter((set) => knownById.has(set.session_id)), points: report.points, unitSystem: unit, machineProfiles: profiles })
    .filter((log) => scored.has(log.sessionId) || !report.current || (knownById.get(log.sessionId)?.machine_profile_id ?? null) === (report.current.machineProfileId ?? null));
  const logs = allLogs.filter((log) => log.date >= cutoff);
  const progress = useMemo(() => annotateSessionProgress(report.points), [report.points]);
  const maxes = useMemo(() => repMaxes(sets.filter((set) => set.exercise_id === exerciseId), new Map(known.map((session) => [session.id, session.workout_date]))).get(exerciseId), [exerciseId, sets, sessions]);
  const exclusions = useMemo(() => buildExerciseScoreReport(exercises, sessions, sets, weights).exclusions.filter((issue) => issue.exerciseId === exerciseId && (issue.date === null || issue.date <= asOf)), [exercises, sessions, sets, weights, exerciseId, asOf]);

  const whole = (value: number) => Math.round(weightFromStorageUnit(value, unit));
  const best = report.points.reduce<(typeof report.points)[number] | null>((top, point) => !top || point.estimated1RM > top.estimated1RM ? point : top, null);
  const latest = ranged.at(-1) ?? null;
  const baseline = before.at(-1) ?? (ranged.length > 1 ? ranged[0] : null);
  const change = latest && baseline ? whole(latest.estimated1RM) - whole(baseline.estimated1RM) : null;
  const valueOf = (point: (typeof report.points)[number]) => metric === "e1rm" ? point.estimated1RM : metric === "points" ? point.score : point.volume;
  const format = (value: number) => metric === "points" ? `${value.toFixed(1)} points` : `${whole(value).toLocaleString()} ${unit}`;
  const firstDate = rangeDays === null ? report.points[0]?.date ?? asOf : cutoff;
  const series = (items: typeof ranged, start: string, end: string) => items.map((point) => ({ label: formatCompactDate(point.date), value: valueOf(point), at: periodPosition(point.date, start, end) }));
  const sinceStart = report.start && report.current && report.start !== report.current ? whole(report.current.estimated1RM) - whole(report.start.estimated1RM) : null;
  const signed = (value: number) => value === 0 ? "No change" : `${value > 0 ? "+" : "−"}${Math.abs(value)}`;

  function contextName(key: string) {
    const point = points.find((item) => item.exerciseId === exerciseId && pointContextKey(item) === key);
    if (key.endsWith(":machine:untagged")) return "No machine chosen";
    if (point?.machineProfileId) return profiles.find((profile) => profile.id === point.machineProfileId)?.label ?? "A machine you removed";
    return "Free weights or bodyweight";
  }
  const contextCount = (key: string) => points.filter((item) => item.exerciseId === exerciseId && pointContextKey(item) === key).length;

  if (!exercise) return <Screen><GroupedList><ListRow title="This exercise isn't here" subtitle="It may have been deleted, or it hasn't loaded yet." /><ListRow title="See all lifts" tone="accent" onPress={() => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId: undefined })} /></GroupedList></Screen>;

  return (
    <Screen>
      {report.current ? <>
        <SegmentedControl accessibilityLabel="Period" value={range} onChange={(next) => preferences.update({ ...preferences.value, range: next })} options={ranges} />
        <AnswerCard question={`Am I getting stronger? · ${chartRangeLabel(range)}`} answer={liftAnswer({ change, unit, since: baseline ? formatCompactDate(baseline.date) : null, sessions: ranged.length })}>
          {latest ? (
            <View style={styles.bigRow} accessible accessibilityLabel={`Latest: ${format(valueOf(latest))}${metric === "e1rm" ? ", estimated max" : metric === "volume" ? " lifted" : ""}`}>
              <Text maxFontSizeMultiplier={ironNumberScaleCap} style={styles.big}>{metric === "points" ? latest.score.toFixed(1) : whole(valueOf(latest)).toLocaleString()}</Text>
              <Text style={styles.unit}>{metric === "e1rm" ? `${unit} estimated max` : metric === "volume" ? `${unit} lifted` : "points"}</Text>
            </View>
          ) : null}
          {ranged.length ? <PeriodChart current={series(ranged, firstDate, asOf)} previous={rangeDays === null ? [] : series(before, addCalendarDays(cutoff, -rangeDays), addCalendarDays(cutoff, -1))} formatValue={format}
            caption={`${metricNote[metric]}${before.length ? "Dashed: the same length of time before." : "Each point is a session."}`} /> : null}
          <SegmentedControl accessibilityLabel="What the chart shows" value={metric} onChange={setMetric} options={metrics} />
        </AnswerCard>
        <View style={styles.stats}>
          <Stat value={`${whole((best ?? report.current).estimated1RM)} ${unit}`} label={`Best · ${formatCompactDate((best ?? report.current).date)}`} />
          <Stat value={String(report.points.length)} label={report.points.length === 1 ? "session" : "sessions"} />
          {sinceStart !== null && report.start ? <Stat value={signed(sinceStart)} label={`Since ${formatCompactDate(report.start.date)}`} accent={sinceStart > 0} /> : null}
        </View>
      </> : (
        <AnswerCard question="Am I getting stronger?" answer={!hasStrengthScore(exercise) ? "This is an exercise you added, so it has no strength score." : allLogs.length ? "Not enough to compare yet." : "You haven't logged this one yet."}>
          <Text style={styles.note}>{hasStrengthScore(exercise) ? "Do two or more counted sets in a session. That starts this lift's history, and the next session shows the change." : "Every set you log is kept here, so you can still see what you did before."}</Text>
        </AnswerCard>
      )}

      {report.contexts.length > 1 ? <Section>
        <SectionHeader title="Machine or weights" />
        <ChoiceList label="Machine or weights" value={report.comparisonKey ?? ""} onChange={setComparisonKey}
          options={report.contexts.map((key) => ({ key, label: contextName(key), detail: `${contextCount(key)} ${contextCount(key) === 1 ? "session" : "sessions"}` }))} />
        <SectionFooter>The same number feels different on another machine, so each has its own history.</SectionFooter>
      </Section> : null}

      <Section>
        <SectionHeader title="Sessions" />
        <GroupedList>
          {(allSessions ? logs : logs.slice(0, firstSessions)).map((log) => (
            <ListRow key={log.sessionId} title={log.date === asOf ? "Today" : formatWeekdayShort(log.date)}
              subtitle={[setsLine(log.rawSets, log.loadType, unit) || "Warm-ups only", report.contexts.length > 1 ? null : log.machineProfileLabel].filter(Boolean).join(" · ")}
              value={progress.get(log.sessionId)?.isPR ? "Record" : log.point ? `${whole(log.point.estimated1RM)} ${unit}` : null} valueTone={progress.get(log.sessionId)?.isPR ? "accent" : "muted"}
              trailing={progress.get(log.sessionId)?.isPR ? <PlateGlyph size={16} /> : null} onPress={() => setOpenEntry(log.sessionId)} />
          ))}
          {!logs.length ? <ListRow title={allLogs.length ? "None in this period" : "No sessions yet"} subtitle={allLogs.length ? `Last trained ${formatCompactDate(allLogs[0].date)}. Pick a longer period to see it.` : undefined} /> : null}
          {logs.length > firstSessions ? <ListRow title={allSessions ? "Show fewer" : `Show all ${logs.length}`} tone="accent" onPress={() => setAllSessions(!allSessions)} /> : null}
        </GroupedList>
      </Section>

      {maxes?.some(Boolean) ? <Section>
        <SectionHeader title="Heaviest sets" />
        <GroupedList>
          {repMaxCounts.map((count, index) => {
            const top = maxes[index];
            return top ? <ListRow key={count} title={count === 1 ? "1 rep or more" : `${count} reps or more`} subtitle={`${top.reps} ${top.reps === 1 ? "rep" : "reps"} · ${top.date === asOf ? "today" : formatCompactDate(top.date)}`}
              value={`${shortLoad(top.weight, loadType, unit)} ${unit}`} valueTone="ink" /> : null;
          })}
        </GroupedList>
        <SectionFooter>Sets you actually did, not estimates.</SectionFooter>
      </Section> : null}

      {report.current ? <GroupedList>
        <ListRow title="Compare with bodyweight" onPress={() => onCompare({ exerciseId, comparisonKey: report.comparisonKey ?? "" })} />
        <ListRow title="How scores work" onPress={() => navigation.navigate("SettingsDetail", { section: "scoring" })} />
      </GroupedList> : null}
      {exclusions.length ? <Section>
        <SectionHeader title="Not counted" />
        <GroupedList>{exclusions.slice(0, 5).map((issue) => <ListRow key={issue.sessionId} title={issue.date ? formatWeekdayShort(issue.date) : "No date"} subtitle={plainReason(issue.reason)} onPress={() => setOpenEntry(issue.sessionId)} />)}</GroupedList>
        <SectionFooter>{exclusions.length > 5 ? `And ${exclusions.length - 5} more. They stay in History.` : "They stay in History, but don't change this lift's numbers."}</SectionFooter>
      </Section> : null}
      {preferences.error ? <Text style={[styles.note, { color: palette.danger }]}>{preferences.error}</Text> : null}
      <EntrySheet sessionId={openEntry} onClose={() => setOpenEntry(null)} />
    </Screen>
  );
}

/** The scoring rules' own words are for the record; this says what to do about it. */
function plainReason(reason: string) {
  if (/older than 14/i.test(reason)) return "Your last weigh-in was more than 14 days earlier.";
  if (/bodyweight observation/i.test(reason)) return "Needs a weigh-in on or before that day.";
  if (/two|working set/i.test(reason)) return "Fewer than two counted sets.";
  return "Its sets don't have enough to compare.";
}

function Stat({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  const { palette, styles } = useStyles();
  return <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}><Text style={[styles.statValue, accent && { color: palette.accent }]}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  bigRow: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: spacing.sm },
  big: { color: palette.ink, ...hybridType.record },
  unit: { color: palette.muted, ...hybridType.callout },
  note: { color: palette.muted, ...hybridType.callout },
  stats: { flexDirection: "row", gap: spacing.md, backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, paddingHorizontal: spacing.lg },
  stat: { flex: 1, paddingVertical: spacing.md, gap: 2 },
  statValue: { color: palette.ink, fontSize: 20, lineHeight: 25, fontWeight: "700", fontVariant: ["tabular-nums"] },
  statLabel: { color: palette.muted, ...hybridType.footnote }
}));
