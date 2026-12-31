import { describe, expect, it } from "vitest";

import { normalizeNavigationPath } from "./appNavigation";
import { phoneTitle } from "./phoneTitles";

const name = (id: number) => (id === 7 ? "Back Squat" : undefined);

describe("phone page titles", () => {
  it("names tabs and pages for the phone apps", () => {
    expect(phoneTitle("Home", undefined, name)).toBe("Today");
    expect(phoneTitle("Social", undefined, name)).toBe("Friends");
    expect(phoneTitle("Settings", undefined, name)).toBe("Profile");
  });

  it("names a progress page after the lift or section it shows", () => {
    expect(phoneTitle("ProgressDetail", { tab: "strength", exerciseId: 7 }, name)).toBe("Back Squat");
    expect(phoneTitle("ProgressDetail", { tab: "strength", exerciseId: 99 }, name)).toBe("Lift");
    expect(phoneTitle("ProgressDetail", undefined, name)).toBe("All lifts");
    expect(phoneTitle("ProgressDetail", { tab: "body" }, name)).toBe("Tape and body map");
  });

  it("names each Profile page", () => {
    expect(phoneTitle("SettingsDetail", { section: "units" }, name)).toBe("Units");
    expect(phoneTitle("SettingsDetail", { section: "nope" }, name)).toBe("Profile");
  });
});

describe("Profile links", () => {
  it("keeps a known section and drops anything else", () => {
    expect(normalizeNavigationPath("/settings/detail?section=units&token=secret")).toBe("/settings/detail?section=units");
    expect(normalizeNavigationPath("/settings/detail?section=admin")).toBe("/settings/detail");
    expect(normalizeNavigationPath("/settings/guided")).toBe("/settings/guided");
  });
});
