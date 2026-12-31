import { PlanChips, type PlanChip } from "@/components/PlanChips";

export type { PlanChip as ExerciseChip };

/**
 * The logger's exercise strip: one scrolling row, a chip per exercise. The current one is
 * accent-filled and done ones carry a check. Tap switches; hold and drag reorders, or drop onto
 * another to pair a superset (PlanChips' gestures). Removing lives in the exercise's options.
 */
export function ExerciseChips(props: {
  items: PlanChip[];
  disabled: boolean;
  onActivate: (id: string) => void;
  onMove: (id: string, targetId: string, placement: "before" | "after") => void;
  onPair: (id: string, targetId: string) => void;
  onUnlink: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return <PlanChips {...props} layout="strip" />;
}
