import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";

import { GroupedList, ListRow, Section, SectionFooter, SectionHeader } from "@/components/GroupedList";
import { Screen } from "@/components/Screen";
import { FilterChips, SearchField } from "@/components/SearchField";
import { useFitnessStore } from "@/store/useFitnessStore";
import type { MuscleGroup } from "@/types";
import { muscles } from "@/utils/theme";

/** Every exercise on phones, logged or not. A logged one opens its history. */
export function HybridExercises() {
  const navigation = useNavigation<{ navigate: (route: string, params?: object) => void }>();
  const exercises = useFitnessStore((state) => state.exercises);
  const sets = useFitnessStore((state) => state.sets);
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | "All">("All");
  const logged = useMemo(() => new Set(sets.map((set) => set.exercise_id)), [sets]);
  const search = query.trim().toLowerCase();
  const groups = muscles.filter((name) => muscle === "All" || name === muscle).map((name) => ({
    name, items: exercises.filter((exercise) => exercise.primary_muscle === name && (!search || `${exercise.name} ${exercise.primary_muscle} ${exercise.secondary_muscle ?? ""}`.toLowerCase().includes(search))).sort((left, right) => left.name.localeCompare(right.name))
  })).filter((group) => group.items.length);
  return (
    <Screen>
      <SearchField label="Search exercises" value={query} onChange={setQuery} />
      <FilterChips label="Muscle" options={["All", ...muscles]} value={muscle} onChange={setMuscle} />
      {groups.map((group) => <Section key={group.name}>
        <SectionHeader title={group.name} />
        <GroupedList>{group.items.map((exercise) => <ListRow key={exercise.id} title={exercise.name} subtitle={exercise.secondary_muscle ? `Also ${exercise.secondary_muscle.toLowerCase()}` : null}
          accessibilityLabel={`${exercise.name}${logged.has(exercise.id) ? "" : ", not logged yet"}`} onPress={logged.has(exercise.id) ? () => navigation.navigate("ProgressDetail", { tab: "strength", exerciseId: exercise.id }) : undefined} />)}</GroupedList>
      </Section>)}
      {groups.length ? <SectionFooter>To add your own exercise, search for it while choosing one for a workout.</SectionFooter> : <GroupedList><ListRow title="No matches" subtitle="Try another name or muscle." /></GroupedList>}
    </Screen>
  );
}
