import { useMemo, useState } from "react";

import { GroupedList, ListRow } from "@/components/GroupedList";
import { FilterChips, SearchField } from "@/components/SearchField";
import { isCalendarDate } from "@/domain/calendar";
import { useFitnessStore } from "@/store/useFitnessStore";
import type { MuscleGroup } from "@/types";
import { formatCompactDate, todayIso } from "@/utils/date";
import { muscles } from "@/utils/theme";
import { weightFromStorageUnit } from "@/utils/units";

/** Every exercise you've logged, most recent first, with its best. History and Progress both list them this way. */
export function ExerciseHistoryList({ onOpen }: { onOpen: (exerciseId: number) => void }) {
  const exercises = useFitnessStore((state) => state.exercises);
  const sessions = useFitnessStore((state) => state.sessions);
  const sets = useFitnessStore((state) => state.sets);
  const points = useFitnessStore((state) => state.exercisePoints);
  const unit = useFitnessStore((state) => state.unitSystem) ?? "lb";
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | "All">("All");
  const today = todayIso();
  const items = useMemo(() => {
    const dates = new Map(sessions.map((session) => [session.id, session.workout_date]));
    const best = new Map<number, number>();
    for (const point of points ?? []) if (point.comparability !== "self_context") best.set(point.exerciseId, Math.max(best.get(point.exerciseId) ?? 0, point.estimated1RM));
    const logged = new Map<number, { ids: Set<number>; last: string }>();
    for (const set of sets) {
      const item = logged.get(set.exercise_id) ?? { ids: new Set<number>(), last: "" };
      const date = dates.get(set.session_id) ?? "";
      item.ids.add(set.session_id);
      if (isCalendarDate(date) && date > item.last) item.last = date;
      logged.set(set.exercise_id, item);
    }
    return exercises.filter((exercise) => logged.has(exercise.id))
      .map((exercise) => ({ exercise, sessions: logged.get(exercise.id)!.ids.size, last: logged.get(exercise.id)!.last, best: best.get(exercise.id) ?? null }))
      .sort((a, b) => b.last.localeCompare(a.last) || a.exercise.name.localeCompare(b.exercise.name));
  }, [exercises, sessions, sets, points]);
  const trained = muscles.filter((name) => items.some((item) => item.exercise.primary_muscle === name));
  const search = query.trim().toLowerCase();
  const shown = items.filter(({ exercise }) => (muscle === "All" || exercise.primary_muscle === muscle) && (!search || `${exercise.name} ${exercise.primary_muscle}`.toLowerCase().includes(search)));

  if (!items.length) return <GroupedList><ListRow title="No exercises yet" subtitle="Each exercise you log gets its own history here." /></GroupedList>;
  return (
    <>
      <SearchField value={query} onChange={setQuery} label="Search your exercises" />
      {trained.length > 1 ? <FilterChips label="Muscle" options={["All", ...trained]} value={muscle} onChange={setMuscle} /> : null}
      <GroupedList>
        {shown.length ? shown.map((item) => (
          <ListRow key={item.exercise.id} title={item.exercise.name}
            subtitle={`${item.exercise.primary_muscle} · ${item.sessions} ${item.sessions === 1 ? "session" : "sessions"}${item.last ? ` · ${item.last === today ? "today" : formatCompactDate(item.last)}` : ""}`}
            value={item.best ? `${Math.round(weightFromStorageUnit(item.best, unit))} ${unit}` : null} valueTone="ink"
            accessibilityLabel={`${item.exercise.name}, ${item.sessions} ${item.sessions === 1 ? "session" : "sessions"}${item.best ? `, best estimated max ${Math.round(weightFromStorageUnit(item.best, unit))} ${unit}` : ""}`}
            onPress={() => onOpen(item.exercise.id)} />
        )) : <ListRow title={search ? `Nothing logged matches "${query.trim()}"` : `No ${muscle.toLowerCase()} exercises logged`} subtitle="Try another name or muscle." />}
      </GroupedList>
    </>
  );
}
