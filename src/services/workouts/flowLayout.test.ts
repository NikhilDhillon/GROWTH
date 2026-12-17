import { describe, expect, it } from "vitest";

import { flowDial } from "@/services/workouts/flowDial";
import {
  dialLabelFit, flowLoggerViewport, flowMetrics, FlowLayoutInput, ghostScale, heroNumberSize, heroTextWidth, ironFlowLoggerViewport, ironFlowMetrics,
  IronFlowLayoutInput, planFlowLayout, planIronFlowLayout
} from "@/services/workouts/flowLayout";

/** Points and safe-area insets of the phones flow mode has to fit, smallest first. */
const devices = {
  "iPhone SE (3rd gen)": { width: 375, height: 667, insets: { top: 20, bottom: 0 } },
  "Android compact": { width: 360, height: 640, insets: { top: 24, bottom: 0 } },
  "iPhone 13 mini": { width: 375, height: 812, insets: { top: 50, bottom: 34 } },
  "iPhone 15 Pro": { width: 393, height: 852, insets: { top: 59, bottom: 34 } },
  "iPhone 15 Pro Max": { width: 430, height: 932, insets: { top: 59, bottom: 34 } }
} as const;

/** The screenshot that started this: Lat Pulldown, a cable stack, three sets last time, a note and machine row. */
const latPulldown: Omit<FlowLayoutInput, "width" | "height"> = {
  lastTimeRows: 3, hasNoteRow: true, hasGhost: true, weightText: "145", repsText: "9"
};

const scenarios: Record<string, { input: Omit<FlowLayoutInput, "width" | "height">; titleLines?: 1 | 2; superset?: boolean; targetLines?: number }> = {
  "lat pulldown": { input: latPulldown },
  "five sets last time, pills on two rows": { input: { ...latPulldown, lastTimeRows: 5, pillsHeight: 80 } },
  "fixing a logged set": { input: { ...latPulldown, editing: true } },
  "step choices open": { input: { ...latPulldown, stepsOpen: true } },
  "long name on two lines, in a superset": { input: latPulldown, titleLines: 2, superset: true },
  "heavy decimal load": { input: { ...latPulldown, weightText: "1102.5", repsText: "12" } },
  // Step choices never show while fixing a set, so this is the most a screen can hold. A superset hides the target note.
  "everything at once": { input: { ...latPulldown, lastTimeRows: 6, pillsHeight: 80, editing: true, weightText: "1102.5", repsText: "12" }, titleLines: 2, superset: true, targetLines: 1 },
  "split day targets and a two-line note": { input: latPulldown, targetLines: 3 },
  // The target note shows only outside a superset, and on one line while a set is being fixed.
  "long name, targets and a two-line note": { input: { ...latPulldown, lastTimeRows: 6, pillsHeight: 80 }, titleLines: 2, targetLines: 3 },
  "long name, targets and a one-line note, fixing a set": { input: { ...latPulldown, lastTimeRows: 6, pillsHeight: 80, editing: true, weightText: "1102.5", repsText: "12" }, titleLines: 2, targetLines: 2 },
  "first time, no last time": { input: { ...latPulldown, lastTimeRows: 0 } }
};

function heroWidth(weight: string, reps: string, size: number) {
  return heroTextWidth(weight, size) + heroTextWidth(reps, size) + Math.round(size * 0.47) * 0.6 + 2 * flowMetrics.timesGap;
}

describe("flow mode layout on phones", () => {
  for (const [deviceName, device] of Object.entries(devices)) {
    for (const [scenarioName, scenario] of Object.entries(scenarios)) {
      it(`${deviceName}: ${scenarioName} fits without overlap`, () => {
        const viewport = flowLoggerViewport(device, { titleLines: scenario.titleLines, superset: scenario.superset, targetLines: scenario.targetLines });
        const plan = planFlowLayout({ ...scenario.input, ...viewport });

        // Every block fits in the column, top to bottom, with the gaps between them.
        expect(plan.fits).toBe(true);
        expect(plan.total).toBeLessThanOrEqual(viewport.height);
        const gaps = (plan.blocks.length - 1) * flowMetrics.gap;
        expect(plan.blocks.reduce((sum, block) => sum + block.height, 0) + gaps).toBe(plan.total);
        for (const block of plan.blocks) expect(block.height).toBeGreaterThan(0);

        // The dial stays a usable size, and never wider than the screen.
        expect(plan.dialScale).toBeGreaterThanOrEqual(flowMetrics.dialMinScale);
        expect(plan.dialWidth).toBeLessThanOrEqual(viewport.width);
        expect(plan.dialHeight).toBe(Math.round(flowDial.height * plan.dialScale));

        // The load picture either has real room or is gone; never a sliver.
        expect(plan.ghostHeight === 0 || plan.ghostHeight >= flowMetrics.ghostMin).toBe(true);
        if (scenario.input.editing) expect(plan.ghostHeight).toBe(0);

        // "weight × reps" stays on one line.
        expect(heroWidth(scenario.input.weightText, scenario.input.repsText, plan.numberSize)).toBeLessThanOrEqual(viewport.width);
        expect(plan.numberSize).toBeGreaterThanOrEqual(flowMetrics.numberMin);
      });
    }
  }

  it("matches the planned layout per phone for the Lat Pulldown screen", () => {
    const summary = Object.fromEntries(Object.entries(devices).map(([name, device]) => {
      const viewport = flowLoggerViewport(device);
      const plan = planFlowLayout({ ...latPulldown, ...viewport });
      return [name, {
        viewport, lastTime: plan.lastTime, ghostHeight: plan.ghostHeight, numberSize: plan.numberSize,
        dial: `${plan.dialWidth}x${plan.dialHeight}`, blocks: plan.blocks.map((block) => `${block.name}:${block.height}`).join(" "), total: plan.total
      }];
    }));
    expect(summary).toMatchSnapshot();
  });
});

describe("what gives way first", () => {
  const width = 361;
  const plan = (height: number, overrides: Partial<FlowLayoutInput> = {}) => planFlowLayout({ ...latPulldown, width, height, ...overrides });

  it("shows everything at full size on a tall screen", () => {
    const tall = plan(900);
    expect(tall.lastTime).toBe("full");
    expect(tall.ghostHeight).toBeGreaterThan(flowMetrics.ghostMin);
    expect(tall.numberSize).toBe(flowMetrics.numberLarge);
    expect(tall.dialScale).toBeCloseTo(width / flowDial.width);
  });

  it("hides the load picture before touching last time", () => {
    const fullNoGhost = plan(600);
    expect(fullNoGhost.ghostHeight).toBe(0);
    expect(fullNoGhost.lastTime).toBe("full");
  });

  it("collapses last time to the current set before shrinking the numbers or dial", () => {
    const compact = plan(530);
    expect(compact.lastTime).toBe("compact");
    expect(compact.numberSize).toBe(flowMetrics.numberLarge);
    expect(compact.dialScale).toBeCloseTo(width / flowDial.width);
  });

  it("shrinks the dial last, and never below its minimum", () => {
    const short = plan(420);
    expect(short.dialScale).toBeLessThan(width / flowDial.width);
    expect(short.dialScale).toBeGreaterThanOrEqual(flowMetrics.dialMinScale);
    const tiny = plan(200);
    expect(tiny.dialScale).toBe(flowMetrics.dialMinScale);
    expect(tiny.fits).toBe(false);
  });

  it("drops last time, then the note row, only when the smallest dial still does not fit", () => {
    const squeezed = plan(395);
    expect(squeezed.fits).toBe(true);
    expect(squeezed.lastTime).toBe("none");
    expect(squeezed.noteRow).toBe(true);
    const tighter = plan(345);
    expect(tighter.fits).toBe(true);
    expect(tighter.noteRow).toBe(false);
  });

  it("grows the load picture back as soon as there is room", () => {
    const heights = [560, 600, 640, 680, 720, 760, 800].map((height) => plan(height, { lastTimeRows: 0 }).ghostHeight);
    for (let index = 1; index < heights.length; index += 1) expect(heights[index]).toBeGreaterThanOrEqual(heights[index - 1]);
  });

  it("budgets the step choices row and editing links", () => {
    const base = plan(900);
    expect(plan(900, { stepsOpen: true }).blocks.map((block) => block.name)).toContain("steps");
    expect(plan(900, { editing: true }).blocks.find((block) => block.name === "hero")!.height)
      .toBe(base.numberLineHeight + flowMetrics.heroCaption + flowMetrics.editCaption + flowMetrics.editLinks);
  });
});

describe("hero numbers", () => {
  it("keeps everyday loads at full size", () => {
    expect(heroNumberSize(343, "145", "9", flowMetrics.numberLarge)).toBe(flowMetrics.numberLarge);
    expect(heroNumberSize(343, "315", "12", flowMetrics.numberLarge)).toBe(flowMetrics.numberLarge);
  });

  it("shrinks long loads until they fit on one line", () => {
    const size = heroNumberSize(300, "1102.5", "12", flowMetrics.numberLarge);
    expect(size).toBeLessThan(flowMetrics.numberLarge);
    expect(heroWidth("1102.5", "12", size)).toBeLessThanOrEqual(300);
  });

  it("counts a decimal point as narrow", () => {
    expect(heroTextWidth("152.5", 60)).toBeLessThan(heroTextWidth("15255", 60));
  });
});

describe("dial labels", () => {
  /** Neighbours on the load ring sit one step apart along its middle. */
  const ring = flowDial.rings.weight;
  const spacing = (ring.r0 + ring.r1) / 2 * ring.degreesPerStep * Math.PI / 180;

  it("leaves three digits at full size", () => {
    expect(dialLabelFit("145")).toBe(1);
    expect(dialLabelFit("9")).toBe(1);
  });

  it("never lets a centred label touch its neighbours", () => {
    for (const [center, neighbour] of [["145", "150"], ["152.5", "155"], ["1000", "1005"], ["1102.5", "1105"], ["10004", "10009"]]) {
      const centerWidth = heroTextWidth(center, 19 * dialLabelFit(center));
      const neighbourWidth = heroTextWidth(neighbour, 13 * dialLabelFit(neighbour));
      expect(centerWidth / 2 + neighbourWidth / 2).toBeLessThanOrEqual(spacing);
    }
  });
});

describe("load picture scaling", () => {
  it("never scales up and shrinks to the room given", () => {
    expect(ghostScale(166)).toBe(1);
    expect(ghostScale(120, 200)).toBe(1);
    expect(ghostScale(166, 83)).toBeCloseTo(0.5);
    expect(ghostScale(0, 50)).toBe(1);
  });
});

describe("flow mode viewport", () => {
  it("takes the safe areas, the bar and the title off the screen", () => {
    expect(flowLoggerViewport(devices["iPhone 15 Pro"])).toEqual({ width: 361, height: 852 - 59 - 34 - 52 - 12 - (8 + 28 + 16) });
    expect(flowLoggerViewport(devices["iPhone 15 Pro"], { titleLines: 2, superset: true }).height)
      .toBe(flowLoggerViewport(devices["iPhone 15 Pro"]).height - 28 - 18);
    expect(flowLoggerViewport(devices["iPhone 15 Pro"], { targetLines: 3 }).height).toBe(flowLoggerViewport(devices["iPhone 15 Pro"]).height - 3 * 18);
  });

  it("caps the content width on wide screens", () => {
    expect(flowLoggerViewport({ width: 1024, height: 1366, insets: { top: 24, bottom: 20 } }).width).toBe(488);
  });
});

describe("Iron flow layout on iPhones", () => {
  const iPhones = { "iPhone SE (3rd gen)": devices["iPhone SE (3rd gen)"], "iPhone 13 mini": devices["iPhone 13 mini"],
    "iPhone 15 Pro": devices["iPhone 15 Pro"], "iPhone 15 Pro Max": devices["iPhone 15 Pro Max"] };
  const bench: Omit<IronFlowLayoutInput, "width" | "height"> = { hasLastTime: true, hasNoteRow: true, hasGhost: true, hasNext: true, weightText: "215", repsText: "7" };
  const ironScenarios: Record<string, { input: Omit<IronFlowLayoutInput, "width" | "height">; titleLines?: 1 | 2; superset?: boolean; targetLines?: number }> = {
    "bench press": { input: bench },
    "pills on two rows": { input: { ...bench, pillsHeight: 80 } },
    "fixing a logged set": { input: { ...bench, editing: true } },
    "step choices open": { input: { ...bench, stepsOpen: true } },
    "heavy decimal load": { input: { ...bench, weightText: "1102.5", repsText: "12" } },
    // Iron's title shrinks to fit one line, so a superset line is the most the title takes.
    "everything at once": { input: { ...bench, pillsHeight: 80, editing: true, weightText: "1102.5", repsText: "12" }, superset: true, targetLines: 1 },
    "split day targets and a two-line note": { input: bench, targetLines: 3 },
    "targets and a one-line note, fixing a set": { input: { ...bench, pillsHeight: 80, editing: true, weightText: "1102.5", repsText: "12" }, targetLines: 2 },
    "last exercise, first time": { input: { ...bench, hasLastTime: false, hasNext: false } }
  };

  for (const [deviceName, device] of Object.entries(iPhones)) {
    for (const [scenarioName, scenario] of Object.entries(ironScenarios)) {
      it(`${deviceName}: ${scenarioName} fits without overlap`, () => {
        const viewport = ironFlowLoggerViewport(device, { titleLines: scenario.titleLines, superset: scenario.superset, targetLines: scenario.targetLines });
        const plan = planIronFlowLayout({ ...scenario.input, ...viewport });
        expect(plan.fits).toBe(true);
        expect(plan.total).toBeLessThanOrEqual(viewport.height);
        expect(plan.blocks.reduce((sum, block) => sum + block.height, 0) + (plan.blocks.length - 1) * ironFlowMetrics.gap).toBe(plan.total);
        expect(plan.blocks.at(-1)).toEqual({ name: "log", height: plan.logHeight });
        expect(plan.dialScale).toBeGreaterThanOrEqual(ironFlowMetrics.dialMinScale);
        expect(plan.dialWidth).toBeLessThanOrEqual(viewport.width);
        expect(plan.ghostHeight === 0 || plan.ghostHeight >= ironFlowMetrics.ghostMin).toBe(true);
        expect(plan.numberSize).toBeGreaterThanOrEqual(ironFlowMetrics.numberMin);
      });
    }
  }

  it("keeps the hero numbers big on everyday phones and shrinks the dial first", () => {
    const pro = planIronFlowLayout({ ...bench, ...ironFlowLoggerViewport(devices["iPhone 15 Pro"]) });
    expect(pro.numberSize).toBe(ironFlowMetrics.numberLarge);
    expect(pro.lastTime).toBe(true);
    expect(pro.noteRow).toBe(true);
  });

  it("matches the planned layout per iPhone for the bench press screen", () => {
    const summary = Object.fromEntries(Object.entries(iPhones).map(([name, device]) => {
      const viewport = ironFlowLoggerViewport(device);
      const plan = planIronFlowLayout({ ...bench, ...viewport });
      return [name, { viewport, lastTime: plan.lastTime, noteRow: plan.noteRow, ghostHeight: plan.ghostHeight, numberSize: plan.numberSize,
        dial: `${plan.dialWidth}x${plan.dialHeight}`, blocks: plan.blocks.map((block) => `${block.name}:${block.height}`).join(" "), total: plan.total }];
    }));
    expect(summary).toMatchSnapshot();
  });
});
