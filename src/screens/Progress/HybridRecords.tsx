import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { GroupedList, ListRow, SectionFooter } from "@/components/GroupedList";
import { PlateGlyph } from "@/components/PlateGlyph";
import { FilterChips } from "@/components/SearchField";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { recordsBetween, repMaxCounts, repMaxes } from "@/screens/Progress/hybridProgressData";
import { useFitnessStore } from "@/store/useFitnessStore";
import { addCalendarDays } from "@/domain/calendar";
import { formatCompactDate, todayIso } from "@/utils/date";
import { hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { weightFromStorageUnit } from "@/utils/units";

type RecordsView = "recent" | "lift" | "reps";
const views: Array<{ key: RecordsView; label: string }> = [{ key: "recent", label: "Recent" }, { key: "lift", label: "By lift" }, { key: "reps", label: "By reps" }];

/** Records on phones: every new best, newest first; each lift's best estimated max; and the heaviest sets for 1, 3, 5, 8 or 10 reps. */
const repLabel = (count: number) => count === 1 ? "1 rep" : `${count} reps`;

export function HybridRecords() {
  const { styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const points = useFitnessStore((state) => state.exercisePoints) ?? [];
  const sets = useFitnessStore((state) => state.sets) ?? [];
  const sessions = useFitnessStore((state) => state.sessions) ?? [];
  const exercises = useFitnessStore((state) => state.exercises) ?? [];
  const unit = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const [view, setView] = useState<RecordsView>("recent");
  const [reps, setReps] = useState<(typeof repMaxCounts)[number]>(5);
  const today = todayIso();
  const all = useMemo(() => recordsBetween(points, "0000-01-01", today), [points, today]);
  const lastMonth = all.filter((record) => record.date >= addCalendarDays(today, -29)).length;
  const bestByLift = useMemo(() => {
    const best = new Map<number, (typeof all)[number]>();
    for (const record of all) if (!best.has(record.exerciseId)) best.set(record.exerciseId, record);
    return [...best.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [all]);
  const maxes = useMemo(() => repMaxes(sets, new Map(sessions.map((session) => [session.id, session.workout_date]))), [sets, sessions]);
  const heaviest = [...maxes.entries()].flatMap(([id, row]) => {
    const best = row[repMaxCounts.indexOf(reps)], name = exercises.find((exercise) => exercise.id === id)?.name;
    return best && name ? [{ id, name, best }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
  const show = (value: number) => `${Math.round(weightFromStorageUnit(value, unit))}`;
  const day = (date: string) => date === today ? "Today" : formatCompactDate(date);
  const open = (exerciseId: number) => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId });

  return (
    <Screen>
      <Text style={styles.summary} accessibilityRole="header">{view === "reps" ? `The heaviest you've done for ${repLabel(reps)} or more` : lastMonth === 1 ? "1 record in 30 days" : `${lastMonth} records in 30 days`}</Text>
      <SegmentedControl options={views} value={view} onChange={setView} accessibilityLabel="Records view" />
      {view === "recent" ? (
        <GroupedList>
          {all.length ? all.slice(0, 50).map((record) => (
            <ListRow key={`${record.exerciseId}-${record.sessionId}`} leading={<PlateGlyph />} title={record.name} subtitle={`Est. max ${show(record.e1RM)} ${unit} · ${day(record.date)}`}
              value={record.gain !== null ? `+${Math.max(1, Math.round(weightFromStorageUnit(record.gain, unit)))} ${unit}` : "First"} valueTone="accent" onPress={() => open(record.exerciseId)} />
          )) : <ListRow title="No records yet" subtitle="Beat your best on any lift and it shows here." />}
        </GroupedList>
      ) : view === "lift" ? (
        <GroupedList>
          {bestByLift.length ? bestByLift.map((record) => (
            <ListRow key={record.exerciseId} title={record.name} subtitle={day(record.date)} value={`${show(record.e1RM)} ${unit}`} valueTone="ink" onPress={() => open(record.exerciseId)} />
          )) : <ListRow title="No lifts logged yet" />}
        </GroupedList>
      ) : (
        <>
          <FilterChips label="Reps" options={repMaxCounts.map((count) => repLabel(count))} value={repLabel(reps)} onChange={(label) => setReps(repMaxCounts.find((count) => repLabel(count) === label)!)} />
          <GroupedList>
            {heaviest.length ? heaviest.map(({ id, name, best }) => (
              <ListRow key={id} title={name} subtitle={`${best.reps} ${best.reps === 1 ? "rep" : "reps"} · ${day(best.date)}`} value={`${show(best.weight)} ${unit}`} valueTone="ink" onPress={() => open(id)} />
            )) : <ListRow title={`No sets of ${reps} or more yet`} />}
          </GroupedList>
          <SectionFooter>Sets you've done, not estimates.</SectionFooter>
        </>
      )}
    </Screen>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  summary: { ...hybridType.footnote, color: palette.muted }
}));
