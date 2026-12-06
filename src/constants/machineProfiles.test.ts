import { describe, expect, it } from "vitest";

import { machineProfilesForExercise } from "@/constants/machineProfiles";
import { MachineProfile } from "@/types";

function profile(id: string, exerciseIds: number[]): MachineProfile {
  return {
    id, label: id, machineType: "selectorized", stackUnit: "lb", increment: 5, minLoad: 0, maxLoad: 200,
    pulleyRatio: "unknown", exerciseIds, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z"
  };
}

const LAT_PULLDOWN = 7;
const LEG_PRESS = 9;
const profiles = [profile("lat-a", [LAT_PULLDOWN]), profile("leg-press", [LEG_PRESS]), profile("unused", []), profile("logged-only", [])];
const history = {
  sessions: [{ id: 1, machine_profile_id: "logged-only" }, { id: 2, machine_profile_id: "leg-press" }],
  sets: [{ session_id: 1, exercise_id: LAT_PULLDOWN }, { session_id: 2, exercise_id: LEG_PRESS }]
};

describe("machineProfilesForExercise", () => {
  it("lists only tags created on, used for or logged with the exercise", () => {
    expect(machineProfilesForExercise(profiles, LAT_PULLDOWN, history).map((item) => item.id)).toEqual(["lat-a", "logged-only"]);
  });

  it("keeps the selected tag listed even when it belongs elsewhere", () => {
    expect(machineProfilesForExercise(profiles, LAT_PULLDOWN, history, "leg-press").map((item) => item.id)).toEqual(["lat-a", "leg-press", "logged-only"]);
  });

  it("lists every tag when no exercise is chosen", () => {
    expect(machineProfilesForExercise(profiles, null, history)).toHaveLength(4);
  });
});
