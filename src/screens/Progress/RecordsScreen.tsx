import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { GroupedList, ListRow, SectionHeader } from "@/components/GroupedList";
import { PlateGlyph } from "@/components/PlateGlyph";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { recordsBetween, repMaxCounts, repMaxes } from "@/screens/Progress/hybridProgressData";
import { useFitnessStore } from "@/store/useFitnessStore";
import { addCalendarDays } from "@/domain/calendar";
import { formatCompactDate, todayIso } from "@/utils/date";
import { hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { weightFromStorageUnit } from "@/utils/units";
import { isIron } from "@/utils/ironTheme";
import { HybridRecords } from "./HybridRecords";

type RecordsView = "recent" | "lift" | "reps";
const views: Array<{ key: RecordsView; label: string }> = [{ key: "recent", label: "Recent" }, { key: "lift", label: "By lift" }, { key: "reps", label: "Rep maxes" }];

/** Records on phones: every new best e1RM, newest first; each lift's best; and each lift's 1/3/5/8/10-rep maxes. */
function ClassicRecords() {
  const { styles } = useStyles();
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const points = useFitnessStore((state) => state.exercisePoints) ?? [];
  const sets = useFitnessStore((state) => state.sets) ?? [];
  const sessions = useFitnessStore((state) => state.sessions) ?? [];
  const exercises = useFitnessStore((state) => state.exercises) ?? [];
  const unit = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const [view, setView] = useState<RecordsView>("recent");
  const today = todayIso();
  const all = useMemo(() => recordsBetween(points, "0000-01-01", today), [points, today]);
  const lastMonth = all.filter((record) => record.date >= addCalendarDays(today, -29)).length;
  const bestByLift = useMemo(() => {
    const best = new Map<number, (typeof all)[number]>();
    for (const record of all) if (!best.has(record.exerciseId)) best.set(record.exerciseId, record);
    return [...best.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [all]);
  const maxes = useMemo(() => repMaxes(sets, new Map(sessions.map((session) => [session.id, session.workout_date]))), [sets, sessions]);
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]));
  const show = (value: number) => `${Math.round(weightFromStorageUnit(value, unit))}`;
  const day = (date: string) => date === today ? "Today" : formatCompactDate(date);
  const open = (exerciseId: number) => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId });

  return (
    <Screen>
      <Text style={styles.summary} accessibilityRole="header">{lastMonth === 1 ? "1 record in 30 days" : `${lastMonth} records in 30 days`}</Text>
      <SegmentedControl options={views} value={view} onChange={setView} accessibilityLabel="Records view" />
      {view === "recent" ? (
        <GroupedList>
          {all.length ? all.slice(0, 50).map((record) => (
            <ListRow key={`${record.exerciseId}-${record.sessionId}`} leading={<PlateGlyph />} title={record.name} subtitle={`${show(record.e1RM)} ${unit} e1RM · ${day(record.date)}`}
              value={record.gain !== null ? `+${Math.max(1, Math.round(weightFromStorageUnit(record.gain, unit)))} ${unit}` : "first"} valueTone="accent" onPress={() => open(record.exerciseId)} />
          )) : <ListRow title="No records yet" subtitle="Your first best e1RM on any lift lands here." />}
        </GroupedList>
      ) : view === "lift" ? (
        <GroupedList>
          {bestByLift.length ? bestByLift.map((record) => (
            <ListRow key={record.exerciseId} title={record.name} subtitle={day(record.date)} value={`${show(record.e1RM)} ${unit}`} valueTone="ink" onPress={() => open(record.exerciseId)} />
          )) : <ListRow title="No lifts logged yet" />}
        </GroupedList>
      ) : (
        <View style={styles.reps}>
          {[...maxes.entries()].filter(([id]) => names.has(id)).sort(([a], [b]) => names.get(a)!.localeCompare(names.get(b)!)).map(([id, row]) => (
            <View key={id}>
              <SectionHeader title={names.get(id)!} action="History" onAction={() => open(id)} />
              <GroupedList>
                {repMaxCounts.map((count, index) => {
                  const best = row[index];
                  return <ListRow key={count} title={count === 1 ? "1 rep" : `${count} reps`} subtitle={best ? `${best.reps === count ? "" : `${best.reps} reps · `}${day(best.date)}` : undefined}
                    value={best ? `${show(best.weight)} ${unit}` : "—"} valueTone={best ? "ink" : "muted"} />;
                })}
              </GroupedList>
            </View>
          ))}
          {!maxes.size ? <GroupedList><ListRow title="No working sets yet" /></GroupedList> : null}
        </View>
      )}
    </Screen>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  summary: { ...hybridType.footnote, color: palette.muted },
  reps: { gap: 4 }
}));

export const RecordsScreen = isIron ? HybridRecords : ClassicRecords;
