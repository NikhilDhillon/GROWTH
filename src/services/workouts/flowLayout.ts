import { flowDial } from "@/services/workouts/flowDial";

/**
 * Flow mode's vertical budget. The logger stacks the set pills, last time, the
 * note row, the hero (load picture and numbers) and the dial in one column that
 * must fit the phone without scrolling. Every block has a fixed height here, and
 * the component renders exactly these heights, so the plan is the layout.
 *
 * When the column is too short, things give way in this order: the load picture
 * shrinks and then hides, last time collapses to the current set's row, the
 * numbers get smaller, and the dial shrinks last.
 */
export const flowMetrics = {
  /** The gap between the logger's blocks (spacing.md). */
  gap: 12,
  pillRow: 36,
  pillRowGap: 8,
  lastLabel: 18,
  lastRow: 30,
  lastRowGap: 2,
  noteRow: 40,
  stepsRow: 32,
  heroCaption: 17,
  editCaption: 17,
  editLinks: 40,
  /** The space under the load picture before the numbers. */
  ghostGap: 12,
  /** A load picture shorter than this reads as a smudge, so it hides instead. */
  ghostMin: 64,
  numberLarge: 68,
  numberSmall: 56,
  numberMin: 36,
  timesGap: 12,
  /** The dial never drops below this scale of its 328-wide frame (a 78pt Done hub). */
  dialMinScale: 0.85
} as const;

/** Flow mode's own chrome above the logger: the close/clock bar and the exercise title. */
export const focusChrome = {
  bar: 52,
  contentPaddingX: 16,
  contentPaddingBottom: 12,
  maxContentWidth: 520,
  titleTop: 8,
  titleLine: 28,
  titleBottom: 16,
  supersetLine: 18,
  /** A split day's targets under the title: the sets × reps · rest line, then up to two lines of note. */
  targetLine: 18
} as const;

export type LastTimeMode = "full" | "compact" | "none";

export type FlowLayoutInput = {
  /** The logger's measured width and height. */
  width: number;
  height: number;
  /** The set pills' measured height (one row is 36). */
  pillsHeight?: number;
  /** Rows in last time's list; 0 when there is none. */
  lastTimeRows: number;
  hasNoteRow: boolean;
  hasGhost: boolean;
  editing?: boolean;
  stepsOpen?: boolean;
  /** The hero's two numbers as shown, e.g. "152.5" and "12". */
  weightText: string;
  repsText: string;
};

export type FlowLayout = {
  lastTime: LastTimeMode;
  /** False only on the very shortest screens, where the note row gives way. */
  noteRow: boolean;
  /** The tallest the load picture may draw; 0 hides it. */
  ghostHeight: number;
  numberSize: number;
  numberLineHeight: number;
  timesSize: number;
  dialScale: number;
  dialWidth: number;
  dialHeight: number;
  /** Each block's height, top to bottom, as rendered. */
  blocks: { name: string; height: number }[];
  /** The column's total height; never more than the input height when fits. */
  total: number;
  fits: boolean;
};

/**
 * How much a dial label shrinks so it never touches its neighbours, which sit
 * one step (about 37pt on the load ring) away: three digits fit at full size,
 * a point counts as half a digit.
 */
export function dialLabelFit(label: string) {
  const digits = label.length - 0.5 * (label.match(/[.,]/g)?.length ?? 0);
  return Math.min(1, 3.3 / Math.max(1, digits));
}

/** Roughly how wide a hero number is: heavy tabular digits are about 0.6em, the point less. */
export function heroTextWidth(text: string, size: number) {
  let width = 0;
  for (const char of text) width += char === "." || char === "," ? size * 0.3 : size * 0.6;
  return width - 1.5 * Math.max(0, text.length - 1);
}

/** The biggest hero number size up to `target` that keeps "weight × reps" on one line. */
export function heroNumberSize(width: number, weightText: string, repsText: string, target: number) {
  let size = target;
  while (size > flowMetrics.numberMin) {
    const times = timesSizeFor(size);
    const total = heroTextWidth(weightText, size) + heroTextWidth(repsText, size) + times * 0.6 + 2 * flowMetrics.timesGap;
    if (total <= width) break;
    size -= 2;
  }
  return size;
}

function timesSizeFor(numberSize: number) {
  return Math.round(numberSize * 0.47);
}

function lastTimeHeight(mode: LastTimeMode, rows: number) {
  if (mode === "none" || rows <= 0) return 0;
  const shown = mode === "compact" ? 1 : rows;
  return flowMetrics.lastLabel + shown * (flowMetrics.lastRow + flowMetrics.lastRowGap);
}

export function planFlowLayout(input: FlowLayoutInput): FlowLayout {
  const width = Math.max(1, input.width);
  const maxDialScale = width / flowDial.width;
  const minDialScale = Math.min(maxDialScale, flowMetrics.dialMinScale);
  const hasLast = input.lastTimeRows > 0;
  let hasNoteRow = input.hasNoteRow;

  function build(lastTime: LastTimeMode, numberTarget: number, dialScale: number, ghostWanted: boolean): FlowLayout {
    const numberSize = heroNumberSize(width, input.weightText, input.repsText, numberTarget);
    const numberLineHeight = Math.round(numberSize * 1.09);
    const blocks: { name: string; height: number }[] = [];
    blocks.push({ name: "pills", height: input.pillsHeight ?? flowMetrics.pillRow });
    if (lastTime !== "none") blocks.push({ name: "lastTime", height: lastTimeHeight(lastTime, input.lastTimeRows) });
    if (hasNoteRow) blocks.push({ name: "note", height: flowMetrics.noteRow });
    const hero = numberLineHeight + flowMetrics.heroCaption
      + (input.editing ? flowMetrics.editCaption + flowMetrics.editLinks : 0);
    blocks.push({ name: "hero", height: hero });
    if (input.stepsOpen) blocks.push({ name: "steps", height: flowMetrics.stepsRow });
    const dialHeight = Math.round(flowDial.height * dialScale);
    blocks.push({ name: "dial", height: dialHeight });
    const gaps = (blocks.length - 1) * flowMetrics.gap;
    const used = blocks.reduce((sum, block) => sum + block.height, 0) + gaps;
    const spare = input.height - used;
    const ghostRoom = spare - flowMetrics.ghostGap;
    const ghostHeight = ghostWanted && input.hasGhost && !input.editing && ghostRoom >= flowMetrics.ghostMin ? Math.floor(ghostRoom) : 0;
    if (ghostHeight) {
      const heroBlock = blocks.find((block) => block.name === "hero")!;
      heroBlock.height += ghostHeight + flowMetrics.ghostGap;
    }
    const total = used + (ghostHeight ? ghostHeight + flowMetrics.ghostGap : 0);
    return {
      lastTime, noteRow: hasNoteRow, ghostHeight, numberSize, numberLineHeight, timesSize: timesSizeFor(numberSize),
      dialScale, dialWidth: Math.round(flowDial.width * dialScale), dialHeight,
      blocks, total, fits: total <= input.height
    };
  }

  const full: LastTimeMode = hasLast ? "full" : "none";
  const compact: LastTimeMode = hasLast ? "compact" : "none";
  // Ghost first, then full last time, then the big numbers, then the dial.
  const attempts: [LastTimeMode, number, boolean][] = [
    [full, flowMetrics.numberLarge, true],
    [full, flowMetrics.numberLarge, false],
    [compact, flowMetrics.numberLarge, false],
    [compact, flowMetrics.numberSmall, false]
  ];
  for (const [lastTime, numbers, ghost] of attempts) {
    const plan = build(lastTime, numbers, maxDialScale, ghost);
    if (plan.fits) return plan;
  }
  // Shrink the dial just enough, never below its minimum. On the very shortest
  // screens last time and then the note row go too, before anything overlaps.
  let plan: FlowLayout | null = null;
  for (const [lastTime, noteRow] of [[compact, input.hasNoteRow], ["none", input.hasNoteRow], ["none", false]] as const) {
    hasNoteRow = noteRow;
    const withoutDial = build(lastTime, flowMetrics.numberSmall, 0, false).total - flowMetrics.gap;
    const room = input.height - withoutDial - flowMetrics.gap;
    const scale = Math.max(minDialScale, Math.min(maxDialScale, Math.floor(room / flowDial.height * 100) / 100));
    plan = build(lastTime, flowMetrics.numberSmall, scale, false);
    if (plan.fits) return plan;
  }
  return plan!;
}

/** How much a load picture of this height shrinks to fit; 1 when it fits or there is no limit. */
export function ghostScale(naturalHeight: number, maxHeight?: number) {
  if (maxHeight === undefined || naturalHeight <= 0 || naturalHeight <= maxHeight) return 1;
  return Math.max(0, maxHeight / naturalHeight);
}

/** The height flow mode's logger gets on a phone, after safe areas, the bar and the exercise title. */
export function flowLoggerViewport(screen: { width: number; height: number; insets: { top: number; bottom: number } },
  options: { titleLines?: 1 | 2; superset?: boolean; targetLines?: number } = {}) {
  const width = Math.min(focusChrome.maxContentWidth, screen.width) - 2 * focusChrome.contentPaddingX;
  const title = focusChrome.titleTop + (options.titleLines ?? 1) * focusChrome.titleLine
    + (options.superset ? focusChrome.supersetLine : 0) + (options.targetLines ?? 0) * focusChrome.targetLine + focusChrome.titleBottom;
  const height = screen.height - screen.insets.top - screen.insets.bottom - focusChrome.bar - focusChrome.contentPaddingBottom - title;
  return { width, height };
}

/**
 * Iron, the phone apps' flow screen: the numbers are the hero (condensed, up to 112pt),
 * last time is one line, and a LOG SET button sits under the dial. Giving way runs:
 * the load picture hides, the dial shrinks to its minimum, the numbers shrink, then
 * the note row and last time go. Web keeps planFlowLayout.
 */
export const ironFlowMetrics = {
  gap: 12,
  pillRow: 36,
  lastRow: 30,
  noteRow: 40,
  stepsRow: 32,
  heroCaption: 18,
  editCaption: 17,
  editLinks: 40,
  ghostGap: 8,
  ghostMin: 56,
  numberLarge: 112,
  numberSmall: 84,
  numberMin: 48,
  /** A line shorter than the font clips the glyph tops on iOS, so the line is the full size. */
  lineRatio: 1,
  /** Condensed digits are about half an em wide. */
  digitWidth: 0.52,
  timesRatio: 0.42,
  timesGap: 10,
  nextLine: 20,
  nextGap: 8,
  logButton: 68,
  /** The dial is only for turning values here (LOG SET logs), so it may get smaller than flow's 0.85. */
  dialMinScale: 0.72,
  dialMaxScale: 1.1
} as const;

export const ironFocusChrome = {
  bar: 52,
  contentPaddingX: 20,
  contentPaddingBottom: 8,
  maxContentWidth: 520,
  titleTop: 4,
  kicker: 16,
  titleLine: 42,
  titleBottom: 12,
  supersetLine: 18,
  targetLine: 18
} as const;

export type IronFlowLayoutInput = Omit<FlowLayoutInput, "lastTimeRows"> & {
  hasLastTime: boolean;
  /** "NEXT · Incline DB Press" over the button, when there is a next exercise. */
  hasNext: boolean;
};

export type IronFlowLayout = Omit<FlowLayout, "lastTime"> & { lastTime: boolean; logHeight: number };

export function ironHeroTextWidth(text: string, size: number) {
  let width = 0;
  for (const char of text) width += char === "." || char === "," ? size * 0.26 : size * ironFlowMetrics.digitWidth;
  return width;
}

export function ironHeroNumberSize(width: number, weightText: string, repsText: string, target: number) {
  let size = target;
  while (size > ironFlowMetrics.numberMin) {
    const total = ironHeroTextWidth(weightText, size) + ironHeroTextWidth(repsText, size)
      + Math.round(size * ironFlowMetrics.timesRatio) * 0.6 + 2 * ironFlowMetrics.timesGap;
    if (total <= width) break;
    size -= 2;
  }
  return size;
}

export function planIronFlowLayout(input: IronFlowLayoutInput): IronFlowLayout {
  const m = ironFlowMetrics;
  const width = Math.max(1, input.width);
  const maxDialScale = Math.min(m.dialMaxScale, width / flowDial.width);
  const minDialScale = Math.min(maxDialScale, m.dialMinScale);
  // Fixing a logged set shows no "next" line: the button saves that set instead.
  const logHeight = m.logButton + (input.hasNext && !input.editing ? m.nextLine + m.nextGap : 0);

  function build(numberTarget: number, dialScale: number, note: boolean, last: boolean, ghostWanted: boolean): IronFlowLayout {
    const numberSize = ironHeroNumberSize(width, input.weightText, input.repsText, numberTarget);
    const numberLineHeight = Math.round(numberSize * m.lineRatio);
    const blocks: { name: string; height: number }[] = [{ name: "pills", height: input.pillsHeight ?? m.pillRow }];
    if (last) blocks.push({ name: "lastTime", height: m.lastRow });
    if (note) blocks.push({ name: "note", height: m.noteRow });
    blocks.push({ name: "hero", height: numberLineHeight + m.heroCaption + (input.editing ? m.editCaption + m.editLinks : 0) });
    if (input.stepsOpen) blocks.push({ name: "steps", height: m.stepsRow });
    const dialHeight = Math.round(flowDial.height * dialScale);
    blocks.push({ name: "dial", height: dialHeight });
    blocks.push({ name: "log", height: logHeight });
    const used = blocks.reduce((sum, block) => sum + block.height, 0) + (blocks.length - 1) * m.gap;
    const ghostRoom = input.height - used - m.ghostGap;
    const ghostHeight = ghostWanted && input.hasGhost && !input.editing && ghostRoom >= m.ghostMin ? Math.floor(ghostRoom) : 0;
    if (ghostHeight) blocks.find((block) => block.name === "hero")!.height += ghostHeight + m.ghostGap;
    const total = used + (ghostHeight ? ghostHeight + m.ghostGap : 0);
    return {
      lastTime: last, noteRow: note, ghostHeight, numberSize, numberLineHeight, timesSize: Math.round(numberSize * m.timesRatio),
      dialScale, dialWidth: Math.round(flowDial.width * dialScale), dialHeight, blocks, total, fits: total <= input.height, logHeight
    };
  }

  /** The largest dial scale that fits with everything else fixed, or null when even the minimum does not. */
  function fitDial(numberTarget: number, note: boolean, last: boolean) {
    const without = build(numberTarget, 0, note, last, false);
    const room = input.height - without.total;
    const scale = Math.min(maxDialScale, Math.floor(room / flowDial.height * 100) / 100);
    return scale >= minDialScale ? build(numberTarget, scale, note, last, scale >= maxDialScale) : null;
  }

  const last = input.hasLastTime;
  const note = input.hasNoteRow;
  // The load picture only when the dial is already full size.
  const roomy = build(m.numberLarge, maxDialScale, note, last, true);
  if (roomy.fits) return roomy;
  const steps: [number, boolean, boolean][] = [];
  for (let size = m.numberLarge; size >= m.numberSmall; size -= 4) steps.push([size, note, last]);
  steps.push([m.numberSmall, false, last], [m.numberSmall, false, false], [m.numberMin, false, false]);
  for (const [size, withNote, withLast] of steps) {
    const plan = fitDial(size, withNote, withLast);
    if (plan) return plan;
  }
  return build(m.numberMin, minDialScale, false, false, false);
}

/** The height Iron's logger gets: safe areas, the bar, and the kicker plus title come off. Iron titles shrink onto one line. */
export function ironFlowLoggerViewport(screen: { width: number; height: number; insets: { top: number; bottom: number } },
  options: { titleLines?: 1 | 2; superset?: boolean; targetLines?: number } = {}) {
  const c = ironFocusChrome;
  const width = Math.min(c.maxContentWidth, screen.width) - 2 * c.contentPaddingX;
  const title = c.titleTop + c.kicker + (options.titleLines ?? 1) * c.titleLine + (options.superset ? c.supersetLine : 0)
    + (options.targetLines ?? 0) * c.targetLine + c.titleBottom;
  const height = screen.height - screen.insets.top - screen.insets.bottom - c.bar - c.contentPaddingBottom - title;
  return { width, height };
}
