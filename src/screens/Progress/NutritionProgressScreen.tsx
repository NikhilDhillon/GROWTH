import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { ChevronRight, Plus } from "lucide-react-native";

import { SheetModal } from "@/components/SheetModal";
import { AnswerCard } from "@/components/AnswerCard";
import { Button } from "@/components/Button";
import { DetailsDisclosure } from "@/components/DetailsDisclosure";
import { GroupedList, ListRow, Section, SectionHeader as GroupHeader } from "@/components/GroupedList";
import { LineGraph } from "@/components/LineGraph";
import { Panel } from "@/components/Panel";
import { PeriodChart, periodPosition } from "@/components/PeriodChart";
import { RangeSlider } from "@/components/RangeSlider";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Body, Label } from "@/components/Text";
import { addCalendarDays } from "@/domain/calendar";
import type { CalendarDate } from "@/domain/types";
import { useReportContext } from "@/hooks/useReportContext";
import { normalizeBodyWeightLogs } from "@/services/body/bodyWeightService";
import { formatNumber } from "@/services/nutrition/food";
import { describeRate } from "@/services/nutrition/goals";
import { formatWeight, reviewCopy } from "@/services/nutrition/reviewCopy";
import { adherenceForRange } from "@/services/nutrition/supplements";
import { averageOf, dateContext, rangeStart, trendPoints, type TrendMetric } from "@/services/nutrition/trends";
import { defaultNutritionPreferences, type NutritionDaySummary, type ReviewDecisionKind } from "@/services/nutrition/types";
import { formatWater, waterUnitLabels } from "@/services/nutrition/water";
import { buildWeeklyReview, hasProposal, reviewAlgorithmVersion, weekStartOf, type ReviewResult } from "@/services/nutrition/weeklyReview";
import { useFitnessStore } from "@/store/useFitnessStore";
import { useNutritionStore } from "@/store/useNutritionStore";
import { chartRangeDays, chartRanges, isChartRange, type ChartRange } from "@/utils/chartRange";
import { formatCompactDate, formatShortDate, formatWeekdayShort } from "@/utils/date";
import { successHaptic, tickHaptic } from "@/utils/haptics";
import { isIron } from "@/utils/ironTheme";
import { pressableFeedback } from "@/utils/touch";
import { useToday } from "@/utils/useToday";
import { GoalSheet } from "@/screens/Nutrition/GoalSheet";
import { LinkButton, useNutritionStyles } from "@/screens/Nutrition/nutritionUi";

type Context = { range: ChartRange; metric: TrendMetric };
const metrics: TrendMetric[] = ["calories", "protein", "water"];
function validContext(value: unknown): value is Context {
  return !!value && typeof value === "object" && isChartRange((value as Context).range) && metrics.includes((value as Context).metric);
}

/**
 * Lifts → Nutrition: the weekly review first, then trends and day history. Everything is read
 * from the signed-in account's own records; nothing here is shared or sent anywhere.
 */
export function NutritionProgressScreen({ progressTabs }: { progressTabs?: ReactNode }) {
  const { palette, styles } = useNutritionStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const today = useToday();
  const account = useFitnessStore((state) => state.currentUser?.id);
  const bodyUnit = useFitnessStore((state) => state.bodyUnitPreferences?.weight ?? state.unitSystem ?? "lb");
  const weightLogs = useFitnessStore((state) => state.bodyWeightLogs);
  const strengthPoints = useFitnessStore((state) => state.exercisePoints) ?? [];
  const setup = useNutritionStore((state) => state.setup);
  const setupError = useNutritionStore((state) => state.setupError);
  const dataVersion = useNutritionStore((state) => state.dataVersion);
  const loadSetup = useNutritionStore((state) => state.loadSetup);
  const loadRange = useNutritionStore((state) => state.loadRange);
  const earliestDate = useNutritionStore((state) => state.earliestDate);
  const decideReview = useNutritionStore((state) => state.decideReview);
  const context = useReportContext(account, "nutrition", { range: "month", metric: "calories" } as Context, validContext);
  const { range, metric } = context.value;
  const [summaries, setSummaries] = useState<NutritionDaySummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [start, setStart] = useState<CalendarDate | null>(null);
  const [historyCount, setHistoryCount] = useState(14);
  const [confirming, setConfirming] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [goalSheet, setGoalSheet] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const reviewStart = addCalendarDays(weekStartOf(today), -21);
  useEffect(() => { void loadSetup().catch(() => undefined); }, [loadSetup]);
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    (async () => {
      const days = chartRangeDays(range);
      const earliest = days === null ? await earliestDate() : null;
      const chartStart = rangeStart(today, days, earliest);
      const from = chartStart < reviewStart ? chartStart : reviewStart;
      const result = await loadRange(from, today);
      if (!cancelled) { setSummaries(result); setStart(chartStart); }
    })().catch((error) => { if (!cancelled) setLoadError(error instanceof Error ? error.message : "Couldn't load nutrition history."); });
    return () => { cancelled = true; };
  }, [range, today, dataVersion, earliestDate, loadRange, reviewStart, attempt]);

  const weighIns = useMemo(() => normalizeBodyWeightLogs(weightLogs ?? []).map((log) => ({ date: log.logged_date, weightLb: log.weight })), [weightLogs]);
  const review: ReviewResult | null = useMemo(() => setup && summaries ? buildWeeklyReview({
    reviewDate: today, goals: setup.goals, guidanceEnabled: setup.preferences.guidanceEnabled, decisions: setup.decisions,
    days: summaries.map((day) => ({ date: day.date, kcal: day.kcal, proteinG: day.proteinG, caloriesComplete: day.caloriesComplete, proteinComplete: day.proteinComplete })),
    weighIns, strengthPoints
  }) : null, [setup, summaries, today, weighIns, strengthPoints]);
  const copy = review ? reviewCopy(review, bodyUnit) : null;
  const unit = setup?.preferences.waterUnit ?? defaultNutritionPreferences.waterUnit;
  const inRange = (summaries ?? []).filter((day) => start !== null && day.date >= start);
  const points = trendPoints(inRange, metric, unit).map((point) => {
    const extra = dateContext(point.date, normalizeBodyWeightLogs(weightLogs ?? []), strengthPoints, bodyUnit);
    return { ...point, details: [...point.details, ...(extra.weight ? [`Weight ${extra.weight}`] : []), ...(extra.lifts.length ? [`Lifts: ${extra.lifts.slice(0, 3).join(", ")}${extra.lifts.length > 3 ? "…" : ""}`] : [])] };
  });
  const average = averageOf(inRange, metric);
  const rangeDates = useMemo(() => {
    if (!start) return [];
    const dates: CalendarDate[] = [];
    for (let date = start; date <= today; date = addCalendarDays(date, 1)) dates.push(date);
    return dates;
  }, [start, today]);
  const supplementCounts = setup?.routines.length ? adherenceForRange(setup.routines, inRange.flatMap((day) => day.supplementEvents), rangeDates, today) : null;
  const history = [...inRange].reverse();

  async function decide(kind: ReviewDecisionKind) {
    if (!review || deciding) return;
    setDeciding(true);
    setDecisionError(null);
    try {
      const decision = { weekStart: review.weekStart, algorithmVersion: reviewAlgorithmVersion, goalId: review.goal?.id ?? null, goalRevision: review.goal?.revision ?? null,
        evidenceKey: review.evidenceKey, action: review.action.kind, decision: kind, decidedAt: new Date().toISOString() };
      const current = review.currentGoal;
      if (kind === "applied") {
        if (review.action.kind !== "increase_calories" || review.action.toKcal === null || !current) throw new Error("This suggestion has nothing to apply.");
        const { id: _id, revision: _revision, createdAt: _createdAt, ...fields } = current;
        await decideReview(decision, { ...fields, calorieTarget: review.action.toKcal, effectiveDate: review.action.effectiveDate }, { id: current.id, revision: current.revision });
      } else {
        await decideReview(decision, null, null);
      }
      successHaptic();
      setConfirming(false);
    } catch (error) {
      setDecisionError(error instanceof Error ? error.message : "Couldn't save that. Try again.");
    } finally {
      setDeciding(false);
    }
  }

  const proposal = review ? hasProposal(review) : false;
  const weekLabel = review ? `${formatCompactDate(review.weekStart)} – ${formatCompactDate(addCalendarDays(review.weekStart, 6))}` : "";
  const goals = (
    <SheetModal visible={goalSheet} transparent animationType="none" statusBarTranslucent onRequestClose={() => setGoalSheet(false)}>
      {goalSheet && setup ? <GoalSheet setup={setup} today={today} onClose={() => setGoalSheet(false)} onSaved={() => setGoalSheet(false)} /> : null}
    </SheetModal>
  );

  if (isIron) {
    const failed = setupError ?? loadError;
    // Half a day of food or water would draw a crash that never happened.
    const charted = inRange.filter((day) => day.date !== today || (metric === "calories" ? day.caloriesComplete : metric === "protein" ? day.proteinComplete : false));
    const spoken = (value: number) => metric === "water" ? `${formatNumber(value, unit === "ml" ? 0 : unit === "l" ? 2 : 1)} ${waterUnitLabels[unit]}` : `${formatNumber(Math.round(value))} ${metric === "calories" ? "kcal" : "g protein"}`;
    const due = supplementCounts ? supplementCounts.scheduled - supplementCounts.pending : 0;
    return (
      <Screen>
        {failed ? <GroupedList><ListRow title="Couldn't load your nutrition" subtitle={failed} /><ListRow title="Try again" tone="accent" onPress={() => { void loadSetup(true).catch(() => undefined); setAttempt((value) => value + 1); }} /></GroupedList> : null}
        <AnswerCard question={review ? `Weekly review · ${weekLabel}` : "Weekly review"} answer={copy?.headline ?? (failed ? "Not available right now." : "Loading…")}>
          {review && copy ? <>
            <Body style={styles.reviewText}>{copy.evidence}</Body>
            {copy.next ? <Body style={styles.notice}>{copy.next}</Body> : null}
            {review.decision ? <Body style={styles.note}>{decisionText(review)}</Body> : null}
            {review.staleDecision ? <Body style={styles.note}>Your logs changed after you decided, so this week was checked again.</Body> : null}
            {review.suppressed ? <Body style={styles.note}>You set this suggestion aside recently, so it isn't repeated yet.</Body> : null}
          </> : null}
          {review && proposal ? confirming && review.action.kind === "increase_calories" && review.action.toKcal !== null ? <>
            <Body style={styles.reviewText}>{`Change your calorie goal from ${formatNumber(review.action.fromKcal)} to ${formatNumber(review.action.toKcal)} kcal, starting ${formatCompactDate(review.action.effectiveDate)}? Earlier days keep the goal they had.`}</Body>
            <Button label={`Change to ${formatNumber(review.action.toKcal)} kcal`} variant="primary" fullWidth loading={deciding} onPress={() => void decide("applied")} />
            <Button label="Not now" fullWidth disabled={deciding} onPress={() => setConfirming(false)} />
          </> : <>
            {review.action.kind === "increase_calories" ? <Button label="See the change" variant="primary" fullWidth disabled={deciding}
              onPress={() => { tickHaptic(); if (review.action.kind === "increase_calories" && review.action.toKcal === null) setGoalSheet(true); else setConfirming(true); }} /> : null}
            <Button label="Keep my goal" fullWidth disabled={deciding} onPress={() => void decide("kept")} />
            <LinkButton label="Dismiss" tone="muted" disabled={deciding} onPress={() => void decide("dismissed")} />
          </> : null}
          {decisionError ? <Body accessibilityRole="alert" style={styles.error}>{decisionError}</Body> : null}
          {review ? <DetailsDisclosure title="How this was worked out"><ReviewDetails review={review} unit={bodyUnit} /></DetailsDisclosure> : null}
        </AnswerCard>

        <SegmentedControl accessibilityLabel="Period" value={range} onChange={(next) => context.update({ ...context.value, range: next })} options={phoneRanges.some((item) => item.key === range) ? phoneRanges : [...phoneRanges, { key: range, label: "Now" }]} />
        <AnswerCard question={metric === "calories" ? "Average calories" : metric === "protein" ? "Average protein" : "Average water"} answer={average.mean === null ? metric === "water" ? "No water logged in this period." : "No finished days in this period." : spoken(average.mean)}>
          <Body style={styles.note}>{average.mean === null ? metric === "water" ? "Log a drink to start." : "Finish a day's food log to include it." : `Across ${average.count} ${metric === "water" ? "" : "finished "}${average.count === 1 ? "day" : "days"}.`}</Body>
          <PeriodChart current={start ? trendPoints(charted, metric, unit).flatMap((point) => point.value === null ? [] : [{ label: formatCompactDate(point.date), value: point.value, at: periodPosition(point.date, start, today) }]) : []} previous={[]} formatValue={spoken}
            empty={metric === "water" ? "Log water on a few days to draw this." : "Log food on a few days to draw this."} caption={metric === "water" ? "Days without a drink are left out. Today joins tomorrow." : "Every day with food, finished or not. Today joins once you finish it."} />
          <SegmentedControl accessibilityLabel="What the chart shows" value={metric} onChange={(next) => context.update({ ...context.value, metric: next })} options={[{ key: "calories", label: "Calories" }, { key: "protein", label: "Protein" }, { key: "water", label: "Water" }]} />
        </AnswerCard>
        {supplementCounts && due > 0 ? <GroupedList><ListRow title="Supplements" value={`${supplementCounts.taken} of ${due} taken`} valueTone="ink"
          subtitle={[supplementCounts.skipped ? `${supplementCounts.skipped} skipped` : null, supplementCounts.unknown ? `${supplementCounts.unknown} not ticked` : null].filter(Boolean).join(" · ") || null} /></GroupedList> : null}

        <Section>
          <GroupHeader title="Days" />
          <GroupedList>
            {history.length ? history.slice(0, historyCount).map((day) => <ListRow key={day.date} title={day.date === today ? "Today" : formatWeekdayShort(day.date)} subtitle={phoneDayLine(day, unit)} onPress={() => navigation.navigate("Nutrition", { date: day.date })} />)
              : <ListRow title={summaries ? "Nothing logged in this period" : failed ? "Not loaded" : "Loading…"} />}
            {history.length > historyCount ? <ListRow title="Show more" tone="accent" onPress={() => setHistoryCount(historyCount + 28)} /> : null}
          </GroupedList>
        </Section>
        {goals}
      </Screen>
    );
  }

  return (
    <Screen>
      {progressTabs}
      {setupError ? <View style={styles.actions}><Body style={[styles.error, { flex: 1 }]}>{setupError}</Body><LinkButton label="Retry" onPress={() => void loadSetup(true).catch(() => undefined)} /></View> : null}
      {loadError ? <Body accessibilityRole="alert" style={styles.error}>{loadError}</Body> : null}

      <Panel>
        <View style={styles.sectionHeader}>
          <Label accessibilityRole="header" style={styles.sectionTitle}>{review ? `Week of ${weekLabel}` : "Weekly review"}</Label>
          <LinkButton label="Log today" onPress={() => navigation.navigate("Nutrition")} />
        </View>
        {review && copy ? (
          <View style={{ gap: 6 }} accessibilityLiveRegion="polite">
            <Body accessibilityRole="header" style={styles.reviewHeadline}>{copy.headline}</Body>
            <Body style={styles.reviewText}>{copy.evidence}</Body>
            {copy.next ? <Body style={styles.notice}>{copy.next}</Body> : null}
            {review.decision ? <Body style={styles.note}>{decisionText(review)}</Body> : null}
            {review.staleDecision ? <Body style={styles.note}>Your logs changed after you last decided, so this week was checked again.</Body> : null}
            {review.suppressed ? <Body style={styles.note}>You set this suggestion aside recently, so it isn't repeated yet.</Body> : null}
          </View>
        ) : !setupError && !loadError ? <Body style={styles.note}>Loading…</Body> : null}

        {review && proposal ? (
          confirming && review.action.kind === "increase_calories" && review.action.toKcal !== null ? (
            <View style={{ gap: 8 }}>
              <Body style={styles.reviewText}>{`Change your calorie goal from ${formatNumber(review.action.fromKcal)} to ${formatNumber(review.action.toKcal)} kcal, starting ${formatShortDate(review.action.effectiveDate)}? Earlier days keep their goal.`}</Body>
              <Button label={`Apply ${formatNumber(review.action.toKcal)} kcal`} variant="primary" fullWidth loading={deciding} onPress={() => void decide("applied")} />
              <LinkButton label="Cancel" tone="muted" onPress={() => setConfirming(false)} />
            </View>
          ) : (
            <View style={styles.actions}>
              {review.action.kind === "increase_calories" ? (
                <Button label="Review change" variant="primary" disabled={deciding} onPress={() => { tickHaptic(); if (review.action.kind === "increase_calories" && review.action.toKcal === null) setGoalSheet(true); else setConfirming(true); }} />
              ) : null}
              <Button label="Keep current" disabled={deciding} onPress={() => void decide("kept")} />
              <LinkButton label="Dismiss" tone="muted" disabled={deciding} onPress={() => void decide("dismissed")} />
            </View>
          )
        ) : null}
        {decisionError ? <Body accessibilityRole="alert" style={styles.error}>{decisionError}</Body> : null}

        {review ? (
          <DetailsDisclosure title="Why?">
            <ReviewDetails review={review} unit={bodyUnit} />
          </DetailsDisclosure>
        ) : null}
      </Panel>

      <Panel>
        <SegmentedControl accessibilityLabel="Chart" value={metric} onChange={(next) => context.update({ ...context.value, metric: next })}
          options={[{ key: "calories", label: "Calories" }, { key: "protein", label: "Protein" }, { key: "water", label: "Water" }]} />
        <LineGraph points={points} tone="neutral" height={190} suffix={metric === "calories" ? " kcal" : metric === "protein" ? " g" : ` ${waterUnitLabels[unit]}`}
          formatValue={(value) => metric === "water" ? formatNumber(value, unit === "ml" ? 0 : unit === "l" ? 2 : 1) : formatNumber(value)}
          emptyMessage={metric === "water" ? "Log water to draw this trend." : "Log food to draw this trend. Days without entries stay blank."} />
        <RangeSlider accessibilityLabel="Nutrition range" value={range} onChange={(next) => context.update({ ...context.value, range: next })} options={chartRanges} />
        <View style={styles.actions}>
          <View style={{ flex: 1, minWidth: 140, gap: 2 }}>
            <Label>{metric === "water" ? "Average" : "Average, finished days"}</Label>
            <Body style={styles.rowValue}>{average.mean === null ? "—" : metric === "water" ? formatWater(average.mean, unit) : `${formatNumber(Math.round(average.mean))} ${metric === "calories" ? "kcal" : "g"}`}</Body>
            <Body style={styles.rowDetail}>{`${average.count} ${average.count === 1 ? "day" : "days"}`}</Body>
          </View>
          {supplementCounts && supplementCounts.scheduled ? (
            <View style={{ flex: 1, minWidth: 140, gap: 2 }} accessible accessibilityLabel={`Supplements: ${supplementCounts.taken} taken, ${supplementCounts.skipped} skipped, ${supplementCounts.unknown} not recorded, of ${supplementCounts.scheduled} scheduled`}>
              <Label>Supplements</Label>
              <Body style={styles.rowValue}>{`${supplementCounts.taken} / ${supplementCounts.scheduled - supplementCounts.pending}`}</Body>
              <Body style={styles.rowDetail}>{`taken · ${supplementCounts.skipped} skipped · ${supplementCounts.unknown} unknown`}</Body>
            </View>
          ) : null}
        </View>
      </Panel>

      <Panel>
        <View style={styles.sectionHeader}><Label accessibilityRole="header" style={styles.sectionTitle}>Days</Label></View>
        {history.length ? history.slice(0, historyCount).map((day) => (
          <Pressable key={day.date} accessibilityRole="button" accessibilityLabel={`${formatShortDate(day.date)}: ${dayLine(day, unit)}`} onPress={() => navigation.navigate("Nutrition", { date: day.date })} style={pressableFeedback(styles.row)}>
            <View style={styles.rowCopy}>
              <Body style={styles.rowTitle}>{day.date === today ? "Today" : formatShortDate(day.date)}</Body>
              <Body style={styles.rowDetail}>{dayLine(day, unit)}</Body>
            </View>
            <ChevronRight size={18} color={palette.muted} />
          </Pressable>
        )) : <Body style={styles.note}>{summaries ? "Nothing logged in this range." : ""}</Body>}
        {history.length > historyCount ? <LinkButton label="Show more" onPress={() => setHistoryCount(historyCount + 28)} /> : null}
        <Button label="Log today" icon={Plus} fullWidth onPress={() => navigation.navigate("Nutrition")} />
      </Panel>

      {goals}
    </Screen>
  );
}

const phoneRanges: Array<{ key: ChartRange; label: string }> = [{ key: "month", label: "1M" }, { key: "quarter", label: "3M" }, { key: "half", label: "6M" }, { key: "year", label: "1Y" }, { key: "all", label: "All" }];

/** A day in words that keep "not entered" apart from zero. */
function phoneDayLine(day: NutritionDaySummary, unit: "ml" | "l" | "floz") {
  return [
    day.entryCount ? day.kcal === null ? "Calories not entered" : `${formatNumber(day.kcal)} kcal` : "No food logged",
    day.entryCount && day.proteinG !== null ? `${formatNumber(day.proteinG)} g protein` : null,
    day.drinkCount ? formatWater(day.waterMl, unit) : null,
    day.entryCount && !(day.caloriesComplete && day.proteinComplete) ? "not finished" : null
  ].filter(Boolean).join(" · ");
}

function dayLine(day: NutritionDaySummary, unit: "ml" | "l" | "floz") {
  const food = day.entryCount
    ? `${day.kcal === null ? "—" : formatNumber(day.kcal)} kcal · ${day.proteinG === null ? "—" : formatNumber(day.proteinG)} g${day.caloriesComplete && day.proteinComplete ? "" : " · partial"}`
    : "No food";
  return [food, day.drinkCount ? formatWater(day.waterMl, unit) : null].filter(Boolean).join(" · ");
}

function decisionText(review: ReviewResult) {
  const decision = review.decision!;
  const when = formatShortDate(decision.decidedAt.slice(0, 10));
  if (decision.decision === "applied") return `You applied this change on ${when}.`;
  if (decision.decision === "kept") return `You kept your current plan on ${when}.`;
  return `You dismissed this on ${when}.`;
}

/** The evidence behind the review: dates, averages, targets, coverage and the lifts used. */
function ReviewDetails({ review, unit }: { review: ReviewResult; unit: "kg" | "lb" }) {
  const { styles } = useNutritionStyles();
  const goal = review.goal;
  const rate = goal ? describeRate(goal, unit) : null;
  return (
    <View style={{ gap: 8 }}>
      {review.weeks.map((week, index) => (
        <View key={week.start} style={{ gap: 2 }}>
          <Label>{`${index === 0 ? "Last week" : index === 1 ? "Week before" : "Two weeks before"} · ${formatCompactDate(week.start)}–${formatCompactDate(week.end)}`}</Label>
          <Body style={styles.rowDetail}>{`Calories ${week.calories.mean === null ? "—" : `${formatNumber(Math.round(week.calories.mean))} kcal`} (${week.calories.completeDays}/7 finished days)`}</Body>
          <Body style={styles.rowDetail}>{`Protein ${week.protein.mean === null ? "—" : `${formatNumber(Math.round(week.protein.mean))} g`} (${week.protein.completeDays}/7 finished days)`}</Body>
          <Body style={styles.rowDetail}>{`Weight ${week.weight.mean === null ? "—" : formatWeight(week.weight.mean, unit, 2)} (${week.weight.dates} weigh-in ${week.weight.dates === 1 ? "day" : "days"})`}</Body>
        </View>
      ))}
      <Body style={styles.rowDetail}>{goal ? `Plan: ${[goal.mode === "track" ? "Track only" : null, goal.calorieTarget ? `${formatNumber(goal.calorieTarget)} kcal` : null, goal.proteinTargetG ? `${formatNumber(goal.proteinTargetG)} g protein` : null, rate].filter(Boolean).join(" · ") || "no targets"}` : "No plan set."}</Body>
      {review.strength.matched.length ? (
        <Body style={styles.rowDetail}>{`Lifts compared (median estimated 1RM, same setup): ${review.strength.matched.map((lift) => `${lift.exerciseName} ${lift.changePercent >= 0 ? "+" : ""}${lift.changePercent.toFixed(1)}%`).join(", ")}`}</Body>
      ) : <Body style={styles.rowDetail}>No lift was trained in both weeks with the same setup.</Body>}
      {review.strength.excluded.length ? <Body style={styles.rowDetail}>{`Not compared (trained in only one week): ${review.strength.excluded.map((lift) => lift.exerciseName).join(", ")}`}</Body> : null}
      {review.skipped.length ? <Body style={styles.rowDetail}>{`Skipped because the plan changed mid-way: ${review.skipped.join(", ")}.`}</Body> : null}
      <Body style={styles.note}>Only finished days count. Weekly weight averages use days with a weigh-in; missing days aren't filled in. Changes within ±2% count as steady. These are general observations, not medical advice.</Body>
    </View>
  );
}
