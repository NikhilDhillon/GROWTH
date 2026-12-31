import { Alert } from "react-native";

import { saveAppLook, type AppLook } from "@/utils/ironTheme";

export const sampleImportJson = `{
  "schemaVersion": 2,
  "unit": "lb",
  "bodyweightUnit": "kg",
  "bodyMeasurementUnit": "in",
  "bodyweight": [
    { "date": "2026-05-24", "weight": 82.4 }
  ],
  "bodyMeasurements": [
    {
      "date": "2026-05-24",
      "weight": 82.4,
      "notes": "Morning check-in",
      "measurements": {
        "chest": 40.2,
        "waist": 32.4,
        "arm_flexed": { "left": 14.1, "right": 14.3 }
      }
    }
  ],
  "workouts": [
    {
      "date": "2026-05-24",
      "notes": "Imported push day",
      "externalId": "optional-stable-id",
      "exercises": [
        {
          "name": "Barbell Bench Press",
          "sets": [
            { "reps": 5, "weight": 225, "rir": 2 },
            { "reps": 5, "weight": 225 }
          ]
        }
      ]
    }
  ]
}`;

/** Flow mode's rest lengths to choose from, 1:30 to 5:00. */
export const restChoices = [90, 120, 150, 180, 240, 300];

export function formatRestChoice(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Styles are built when the app loads, so a new look applies after GROWTH restarts. */
export function confirmLookChange(look: AppLook, label: string) {
  Alert.alert(`Switch to ${label}?`, "GROWTH restarts to apply the new look. Your data and any workout in progress stay as they are.", [
    { text: "Cancel", style: "cancel" },
    { text: "Restart", onPress: () => {
      saveAppLook(look);
      void import("expo").then(({ reloadAppAsync }) => reloadAppAsync("Switching look"))
        .catch(() => Alert.alert("Close and reopen GROWTH", `${label} applies the next time GROWTH opens.`));
    } }
  ]);
}
