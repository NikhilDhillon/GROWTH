import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";

import { Button } from "@/components/Button";
import { ExerciseHistoryList } from "@/components/ExerciseHistoryList";
import { GroupedList, ListRow, Section, SectionHeader } from "@/components/GroupedList";
import { MonthCalendar } from "@/components/MonthCalendar";
import { PlateGlyph } from "@/components/PlateGlyph";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { projectWorkoutHistory } from "@/domain/workoutHistory";
import { buildHistoryRows, groupByWeek, weekTitle, type HistoryRow } from "@/screens/Logs/historyModel";
import { useFitnessStore } from "@/store/useFitnessStore";
import { addCalendarDays } from "@/domain/calendar";
import { formatWeekdayDate, formatWeekdayShort, todayIso } from "@/utils/date";
import { buildPreviousLogs } from "@/utils/logs";
import { annotateSessionProgress } from "@/utils/sessionDisplay";

type HistoryView = "workouts" | "exercises";
const pageSize = 15;

/** History on phones: the month, then every workout by week. A row opens the workout, where its sets can be read, corrected or deleted. */
export function HybridHistoryScreen() {
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const exercises = useFitnessStore((state) => state.exercises);
  const sessions = useFitnessStore((state) => state.sessions);
  const sets = useFitnessStore((state) => state.sets);
  const points = useFitnessStore((state) => state.exercisePoints);
  const unitSystem = useFitnessStore((state) => state.unitSystem);
  const machineProfiles = useFitnessStore((state) => state.machineProfiles);
  const completedGuidedWorkouts = useFitnessStore((state) => state.completedGuidedWorkouts);
  const workoutArchiveEvidence = useFitnessStore((state) => state.workoutArchiveEvidence);
  const workoutRecords = useFitnessStore((state) => state.workoutRecords);
  const workoutReferences = useFitnessStore((state) => state.workoutReferences);
  const [view, setView] = useState<HistoryView>("workouts");
  const [visible, setVisible] = useState(pageSize);
  const today = todayIso();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [chosen, setChosen] = useState<string | null>(null);
  const history = useMemo(() => projectWorkoutHistory({ sessions, sets, exercises, completedGuidedWorkouts, workoutArchiveEvidence, workoutRecords, workoutReferences }),
    [sessions, sets, exercises, completedGuidedWorkouts, workoutArchiveEvidence, workoutRecords, workoutReferences]);
  const rows = useMemo(() => {
    const progress = annotateSessionProgress(points ?? []);
    const muscles = new Map(exercises.map((exercise) => [exercise.id, exercise.primary_muscle]));
    return buildHistoryRows({ workouts: history.workouts, logs: buildPreviousLogs({ exercises, sessions, sets, points, unitSystem, machineProfiles }),
      records: (id) => progress.get(id)?.isPR ?? false, muscleOf: (id) => muscles.get(id) });
  }, [history, exercises, sessions, sets, points, unitSystem, machineProfiles]);
  const trained = new Set(rows.filter((row) => row.date && row.sets).map((row) => row.date!));
  const recordDays = new Set(rows.filter((row) => row.date && row.records).map((row) => row.date!));
  const inMonth = rows.filter((row) => row.date?.startsWith(month) && row.sets);
  const monthRecords = inMonth.reduce((total, row) => total + row.records, 0);
  const shown = chosen ? rows.filter((row) => row.date === chosen) : rows.slice(0, visible);
  const open = (row: HistoryRow) => navigation.navigate("WorkoutSummary", { workoutId: row.workoutId });

  // A day with one workout opens it; a day with several, or none, says so in the list.
  function pickDay(date: string | null) {
    const onDay = date ? rows.filter((row) => row.date === date) : [];
    if (onDay.length === 1) return open(onDay[0]);
    setChosen(date);
  }

  function when(date: string | null) {
    if (!date) return "No date";
    return date === today ? "Today" : date === addCalendarDays(today, -1) ? "Yesterday" : formatWeekdayShort(date);
  }

  function renderRow(row: HistoryRow) {
    const facts = [when(row.date), row.minutes ? duration(row.minutes) : null, row.sets ? `${row.sets} ${row.sets === 1 ? "set" : "sets"}` : "No sets"].filter(Boolean).join(" · ");
    const records = row.records ? row.records === 1 ? "Record" : `${row.records} records` : null;
    return <ListRow key={row.key} title={row.title} subtitle={facts} value={row.active ? "In progress" : records} valueTone="accent" trailing={records && !row.active ? <PlateGlyph size={16} /> : null} onPress={() => open(row)} />;
  }

  return (
    <Screen>
      <SegmentedControl accessibilityLabel="History view" value={view} onChange={setView} options={[{ key: "workouts", label: "Workouts" }, { key: "exercises", label: "Exercises" }]} />
      {view === "exercises" ? <ExerciseHistoryList onOpen={(exerciseId) => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId })} />
        : !rows.length ? <GroupedList><ListRow title="No workouts yet" subtitle="Finish one and it's kept here, set by set." /><ListRow title="Go to Today" tone="accent" onPress={() => navigation.navigate("Home")} /></GroupedList>
        : <>
          <MonthCalendar month={month} today={today} trained={trained} records={recordDays} selected={chosen} onMonth={setMonth} onSelect={pickDay}
            summary={`${inMonth.length} ${inMonth.length === 1 ? "workout" : "workouts"}${monthRecords ? ` · ${monthRecords} ${monthRecords === 1 ? "record" : "records"}` : ""}`} />
          {history.issues.some((issue) => issue.code === "invalid_archive_metadata") ? <GroupedList><ListRow title="Some old workouts are missing details" subtitle="Their sets are safe. Only a name or duration couldn't be read." /></GroupedList> : null}
          {chosen ? (
            <Section>
              <SectionHeader title={formatWeekdayDate(chosen)} action="Show all" onAction={() => setChosen(null)} />
              <GroupedList>{shown.length ? shown.map(renderRow) : <ListRow title="Nothing logged this day" />}</GroupedList>
            </Section>
          ) : groupByWeek(shown).map(([start, items]) => (
            <Section key={start ?? "none"}>
              <SectionHeader title={weekTitle(start, today)} />
              <GroupedList>{items.map(renderRow)}</GroupedList>
            </Section>
          ))}
          {!chosen && rows.length > visible ? <Button label="Show older workouts" fullWidth onPress={() => setVisible((count) => count + pageSize * 2)} /> : null}
        </>}
    </Screen>
  );
}

function duration(minutes: number) {
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
