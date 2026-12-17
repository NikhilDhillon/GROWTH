import { useEffect, useRef, useState } from "react";
import { GestureResponderEvent, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Line, Path, Polygon, Rect, Stop, Text as SvgText } from "react-native-svg";

const watchTicks = 60;
/** The rest ring reads like a kitchen timer: a full turn is three minutes. */
const restFaceSeconds = 180;
const secondsPerTick = restFaceSeconds / watchTicks;
import { Check, ChevronRight, Plus, Settings2 } from "lucide-react-native";
import { LayoutAnimation } from "react-native";

import { FlowLoadGhost } from "@/components/FlowLoadGhost";
import { Body } from "@/components/Text";
import { restLimits } from "@/constants/guidedWorkout";
import { isLoggedSet } from "@/services/workouts/setCapture";
import type { FlowLoadGhostKind } from "@/services/workouts/loadGhost";
import { angleAt, angleDelta, dialPoint, flowDial, FlowRing, maxRoll, ringAt, ringPath, rolledValue, settledRoll } from "@/services/workouts/flowDial";
import { dialLabelFit, flowMetrics, planFlowLayout, planIronFlowLayout } from "@/services/workouts/flowLayout";
import type { LoggedSetDraft } from "@/types";
import { confirmHaptic, heavyHaptic, tickHaptic, warningHaptic } from "@/utils/haptics";
import { RollingText, useReduceMotion } from "@/components/ironMotion";
import { restClock, spokenDuration } from "@/components/WorkoutStrip";
import { calculateEstimated1RM } from "@/services/strength/strengthService";
import { iron, ironFont, ironMetrics, ironNumberScaleCap, ironOr, ironType, isIron } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";

export type FlowRest = {
  remaining: number;
  total: number;
  /** The next set of this exercise, e.g. "210 × 8"; null after its last set. */
  next: string | null;
  nextExercise: string | null;
  canAddSet: boolean;
  /** Sets are still waiting, so the one just done can be made the last. */
  canEnd: boolean;
};

type Props = {
  sets: readonly LoggedSetDraft[];
  /** The row the dial logs next; null once every row is logged. */
  row: number | null;
  weight: number;
  reps: number;
  weightStep: number;
  /** "lb", "lb added" or "lb assist". */
  weightCaption: string;
  formatLoad: (load: number) => string;
  rest: FlowRest | null;
  /** Shown once every set is logged, e.g. while the exercise saves. */
  status?: string | null;
  /** Fill the screen: the numbers take the free space and the dial sits at the bottom. */
  fill?: boolean;
  /** The dial is reopening an already logged set (row) to correct it. */
  editing?: boolean;
  /** A faint bar or cable stack above the numbers, showing the settled load. */
  loadGhost?: FlowLoadGhostKind | null;
  disabled?: boolean;
  onChange: (values: { weight: number; reps: number }) => void;
  onLog: () => void;
  onSkipRest: () => void;
  /** A working set at the end, or a warm-up as the next set. */
  onAddSet: (warmup?: boolean) => void;
  /** Holding Done: log the dialed set as the exercise's last. */
  onLogLast?: () => void;
  /** Drop the waiting sets, so the set just done was the last. */
  onEndExercise?: () => void;
  /** What you did last time, under the set row: when, and each working set, e.g. "95 × 8". */
  lastTime?: { ago: string; sets: readonly string[] } | null;
  /** Tapping last time opens the exercise's full history. */
  onLastTimePress?: () => void;
  /** The weight dial's step choices; picking one is remembered. */
  stepChoices?: readonly number[];
  onStepChange?: (step: number) => void;
  /** The machine this exercise is on, beside the note; tapping it picks another. */
  machine?: { label: string; onPress: () => void } | null;
  /** Winding the rest ring: the rest now ends this many seconds from now. */
  onAdjustRest?: (seconds: number) => void;
  /** The current exercise's note, shown under the set pills; tapping it opens the note. */
  note?: string;
  onNote?: () => void;
  /** Tapping a finished set's pill reopens it on the dial. */
  onEditSet?: (row: number) => void;
  /** While editing: put the set back in the queue, or leave it as it was. */
  onUnlog?: () => void;
  onCancelEdit?: () => void;
  /** Phones (Iron): the next exercise's name, over the LOG SET button. */
  nextLabel?: string | null;
  /** Phones (Iron): what to beat today, e.g. "266", beside last time. */
  toBeat?: string | null;
};

/** "lb" reads as "pounds" to VoiceOver. */
function spokenUnit(caption: string) {
  return caption.replace(/^lb\b/, "pounds").replace(/^kg\b/, "kilograms");
}

type Roll = { base: number; roll: number };

const { width: frameWidth, height: frameHeight, cx, cy, hub } = flowDial;
const ringOrder: FlowRing[] = ["weight", "reps"];
/** SVG text on the web does not inherit the app's system font. */
const dialFont = Platform.OS === "web" ? "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" : undefined;
/** Momentum runs on elapsed time, so slow or throttled frames never stretch a spin out. */
const frictionPerMs = 0.992;
/** Degrees per millisecond; a hard flick still travels only a handful of values. */
const maxSpin = 1.1;
const maxCoastMs = 1200;
/** Holding Done this long logs the set as the last one; the ring shows only after a tap would have ended. */
const holdMs = 600;
const holdShowMs = 120;
const holdRadius = flowDial.hub + 5;

function formatRest(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Flow mode: the next set's weight and reps are read at the top and changed by
 * rolling the dial underneath like a timer wheel. A flick keeps it spinning, it
 * settles on a value, and each value passing the marker ticks. The hub logs the
 * set or skips rest.
 */
export function FlowSetLogger(props: Props) {
  const { sets, row, weight, reps, weightStep, weightCaption, formatLoad, rest, status, fill = false, editing = false, disabled = false } = props;
  const { palette, styles } = useStyles();
  const [width, setWidth] = useState(0);
  const [activeRing, setActiveRing] = useState<FlowRing | null>(null);
  const [, setFrameCount] = useState(0);
  const dialRef = useRef<View>(null);
  const rolls = useRef<Record<FlowRing, Roll>>({ weight: { base: weight, roll: 0 }, reps: { base: reps, roll: 0 } });
  const shown = useRef<Record<FlowRing, number>>({ weight, reps });
  const motion = useRef<{ ring: FlowRing; last: number; time: number; velocity: number } | null>(null);
  const frame = useRef<number | null>(null);
  const coasting = useRef<FlowRing | null>(null);
  const settledLoad = useRef(weight);
  const [adding, setAdding] = useState(false);
  const [typing, setTyping] = useState<{ ring: FlowRing | "step"; text: string } | null>(null);
  const [stepOpen, setStepOpen] = useState(false);
  const [hold, setHold] = useState(0);
  const holdFrame = useRef<number | null>(null);
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  const [pillsHeight, setPillsHeight] = useState<number>(flowMetrics.pillRow);

  const scale = width / frameWidth;
  const resting = Boolean(rest);
  const turning = row !== null && !resting && !disabled;
  const loggedCount = sets.filter(isLoggedSet).length;

  // Values set elsewhere (a new set, an undo) reset the wheels whenever they are at rest.
  if (!motion.current && frame.current === null) {
    for (const [ring, value] of [["weight", weight], ["reps", reps]] as const) {
      if (rolls.current[ring].base !== value || rolls.current[ring].roll !== 0) rolls.current[ring] = { base: value, roll: 0 };
      shown.current[ring] = value;
    }
  }
  // The load picture follows the wheel only once it has settled.
  if (!motion.current && frame.current === null) settledLoad.current = weight;
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    if (holdFrame.current !== null) cancelAnimationFrame(holdFrame.current);
  }, []);

  const stepOf = (ring: FlowRing) => ring === "reps" ? 1 : weightStep;
  const minimumOf = (ring: FlowRing) => ring === "reps" ? 1 : 0;
  const valueOf = (ring: FlowRing) => rolledValue(rolls.current[ring].base, rolls.current[ring].roll, ring, stepOf(ring), minimumOf(ring));
  const redraw = () => setFrameCount((count) => count + 1);

  function report(ring: FlowRing) {
    const value = valueOf(ring);
    if (value === shown.current[ring]) return;
    shown.current[ring] = value;
    tickHaptic();
    props.onChange({ weight: valueOf("weight"), reps: valueOf("reps") });
  }

  function framePoint(event: GestureResponderEvent) {
    const native = event.nativeEvent as unknown as Record<string, any>;
    const node = dialRef.current as unknown as { getBoundingClientRect?: () => { left: number; top: number } } | null;
    let point: { x: number; y: number } | null = null;
    if (Platform.OS === "web" && node?.getBoundingClientRect) {
      const touch = native.touches?.[0] ?? native.changedTouches?.[0];
      const clientX = touch?.clientX ?? native.clientX;
      const clientY = touch?.clientY ?? native.clientY;
      if (typeof clientX === "number" && typeof clientY === "number") {
        const rect = node.getBoundingClientRect();
        point = { x: clientX - rect.left, y: clientY - rect.top };
      }
    }
    if (!point && typeof native.locationX === "number" && typeof native.locationY === "number") point = { x: native.locationX, y: native.locationY };
    return point && scale > 0 ? { x: point.x / scale, y: point.y / scale } : null;
  }

  function stopMomentum() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    coasting.current = null;
  }

  function grab(event: GestureResponderEvent) {
    const point = framePoint(event);
    const ring = point ? ringAt(point.x, point.y) : null;
    if (!point || !ring) return;
    stopMomentum();
    motion.current = { ring, last: angleAt(point.x, point.y), time: Date.now(), velocity: 0 };
    setActiveRing(ring);
  }

  function turn(event: GestureResponderEvent) {
    const current = motion.current;
    const point = framePoint(event);
    if (!current || !point) return;
    const angle = angleAt(point.x, point.y);
    const delta = angleDelta(current.last, angle);
    const now = Date.now();
    const state = rolls.current[current.ring];
    const limit = maxRoll(state.base, current.ring, stepOf(current.ring), minimumOf(current.ring));
    // A little give past the lowest value, pulled back when released.
    state.roll = Math.min(limit + flowDial.rings[current.ring].degreesPerStep * 0.35, state.roll + delta);
    const sample = Math.max(-maxSpin, Math.min(maxSpin, delta / Math.max(8, now - current.time)));
    current.velocity = 0.6 * current.velocity + 0.4 * sample;
    current.last = angle;
    current.time = now;
    report(current.ring);
    redraw();
  }

  function release() {
    const current = motion.current;
    if (!current) return;
    motion.current = null;
    setActiveRing(null);
    const ring = current.ring;
    coasting.current = ring;
    // A finger that stopped before lifting leaves the wheel where it is.
    let velocity = Date.now() - current.time > 90 ? 0 : current.velocity;
    const started = Date.now();
    let last = started;
    const run = () => {
      const now = Date.now();
      const elapsed = Math.min(250, now - last);
      last = now;
      const state = rolls.current[ring];
      const limit = maxRoll(state.base, ring, stepOf(ring), minimumOf(ring));
      if (Math.abs(velocity) > 0.01 && state.roll < limit && now - started < maxCoastMs) {
        state.roll = Math.min(limit, state.roll + velocity * elapsed);
        velocity *= Math.pow(frictionPerMs, elapsed);
      } else {
        const target = settledRoll(Math.min(state.roll, limit), ring);
        const gap = target - state.roll;
        if (Math.abs(gap) < 0.3) {
          state.roll = target;
          report(ring);
          rolls.current[ring] = { base: valueOf(ring), roll: 0 };
          frame.current = null;
          coasting.current = null;
          redraw();
          return;
        }
        state.roll += gap * (1 - Math.pow(0.75, elapsed / 16));
      }
      report(ring);
      redraw();
      frame.current = requestAnimationFrame(run);
    };
    frame.current = requestAnimationFrame(run);
  }

  function ringMarks(ring: FlowRing) {
    const { r0, r1, degreesPerStep } = flowDial.rings[ring];
    const middle = (r0 + r1) / 2;
    const state = rolls.current[ring];
    const center = Math.round(-state.roll / degreesPerStep);
    const marks = [];
    for (let index = center - 8; index <= center + 8; index += 1) {
      const angle = index * degreesPerStep + state.roll;
      const value = Math.round((state.base + index * stepOf(ring)) * 100) / 100;
      if (Math.abs(angle) > 112 || value < minimumOf(ring)) continue;
      if (Math.abs(index - center) <= 2) {
        const nearness = Math.max(0, 1 - Math.abs(angle) / degreesPerStep);
        const point = dialPoint(middle, angle);
        const label = ring === "reps" ? String(value) : formatLoad(value);
        // Long loads like 152.5 or 1000 are set smaller so neighbours never touch.
        const fit = dialLabelFit(label);
        marks.push(<SvgText key={`${ring}-${index}`} x={point.x} y={point.y + 5 + 2 * nearness} textAnchor="middle" fontFamily={dialFont}
          fill={nearness > 0.5 ? palette.ink : palette.muted} fontSize={(13 + 6 * nearness) * fit} fontWeight={nearness > 0.5 ? "800" : "600"}>
          {label}
        </SvgText>);
      } else {
        const inner = dialPoint(middle - 3, angle), outer = dialPoint(middle + 3, angle);
        marks.push(<Line key={`${ring}-${index}`} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} stroke={isIron ? palette.muted : palette.border} strokeWidth={1.5} strokeLinecap="round" />);
      }
    }
    return marks;
  }

  /** A typed number replaces the dial's value; a typed step becomes the dial's step. */
  function commitTyping() {
    const current = typing;
    setTyping(null);
    if (!current) return;
    const value = Number(current.text.replace(",", "."));
    if (!current.text.trim() || !Number.isFinite(value)) return;
    if (current.ring === "step") {
      if (value > 0 && value <= 100) props.onStepChange?.(Math.round(value * 100) / 100);
      setStepOpen(false);
      return;
    }
    if (current.ring === "reps") props.onChange({ weight, reps: Math.max(1, Math.min(999, Math.round(value))) });
    else props.onChange({ weight: Math.max(0, Math.min(9999, Math.round(value * 100) / 100)), reps });
  }

  function numberField(ring: FlowRing | "step", style: object, label: string) {
    return <TextInput accessibilityLabel={label} autoFocus selectTextOnFocus value={typing?.text ?? ""} keyboardType={ring === "reps" ? "number-pad" : "decimal-pad"}
      returnKeyType="done" onChangeText={(text) => setTyping((value) => value && { ...value, text })} onSubmitEditing={commitTyping} onBlur={commitTyping}
      style={style} />;
  }

  function startHold() {
    if (!props.onLogLast || row === null || resting || editing || disabled) return;
    const started = Date.now();
    const run = () => {
      const elapsed = Date.now() - started;
      setHold(elapsed < holdShowMs ? 0 : Math.min(1, elapsed / holdMs));
      if (elapsed < holdMs) holdFrame.current = requestAnimationFrame(run);
      else holdFrame.current = null;
    };
    holdFrame.current = requestAnimationFrame(run);
  }

  function endHold() {
    if (holdFrame.current !== null) cancelAnimationFrame(holdFrame.current);
    holdFrame.current = null;
    setHold(0);
  }

  function nudge(ring: FlowRing, direction: 1 | -1) {
    const value = Math.max(minimumOf(ring), Math.round((valueOf(ring) + direction * stepOf(ring)) * 100) / 100);
    props.onChange(ring === "reps" ? { weight, reps: value } : { weight: value, reps });
  }

  const hubLabel = resting ? "Skip" : editing ? "Save" : row !== null ? hold > 0.3 ? "Last set" : "Done" : "…";
  const hubAccessibility = resting ? "Skip rest" : editing ? `Save set ${(row ?? 0) + 1} as ${formatLoad(weight)} ${weightCaption} for ${reps} reps`
    : row !== null ? `Log ${formatLoad(weight)} ${weightCaption} for ${reps} reps` : status ?? "Saving";
  const onHub = resting ? props.onSkipRest : row !== null ? () => { confirmHaptic(); props.onLog(); } : undefined;
  let working = 0;
  const setNames = sets.map((set) => set.isWarmup ? "Warm-up" : `Set ${++working}`);
  // Last session lists working sets only, so the dialed row lines up with it by its working-set number.
  const workingOrdinal = row === null || sets[row]?.isWarmup ? null : sets.slice(0, row).filter((set) => !set.isWarmup).length;
  const restCaption = !rest ? "" : rest.next ? `next ${rest.next}` : rest.nextExercise ? `next: ${rest.nextExercise}` : "rest";
  const canHold = Boolean(props.onLogLast) && row !== null && !resting && !editing;
  const showStep = turning && !editing && Boolean(props.stepChoices?.length && props.onStepChange);
  const stepChoices = props.stepChoices ?? [];
  const steps = stepChoices.includes(weightStep) ? stepChoices : [...stepChoices, weightStep].sort((a, b) => a - b);
  // Filling the screen, every block gets a height from the plan so nothing overlaps on short phones.
  const ironPlan = isIron && fill && area ? planIronFlowLayout({
    width: area.width, height: area.height, pillsHeight, hasLastTime: Boolean(props.lastTime?.sets.length), hasNext: Boolean(props.nextLabel),
    hasNoteRow: Boolean(props.onNote || props.machine), hasGhost: Boolean(props.loadGhost), editing, stepsOpen: showStep && stepOpen,
    weightText: formatLoad(weight), repsText: String(reps)
  }) : null;
  const plan = !isIron && fill && area ? planFlowLayout({
    width: area.width, height: area.height, pillsHeight, lastTimeRows: props.lastTime?.sets.length ?? 0,
    hasNoteRow: Boolean(props.onNote || props.machine), hasGhost: Boolean(props.loadGhost), editing, stepsOpen: showStep && stepOpen,
    weightText: formatLoad(weight), repsText: String(reps)
  }) : null;
  const lastRows = props.lastTime?.sets ?? [];
  // Collapsed, last time keeps only the row matching the set on the dial.
  const lastFocus = Math.min(lastRows.length - 1, workingOrdinal ?? (row === null ? lastRows.length - 1 : 0));
  const layout = ironPlan ?? plan;
  const showGhost = Boolean(props.loadGhost) && (!layout || layout.ghostHeight > 0);
  const reduceMotion = useReduceMotion();
  const ironLog = () => {
    if (!reduceMotion) LayoutAnimation.configureNext({ duration: 120, update: { type: "easeOut" }, create: { type: "easeOut", property: "opacity" } });
    heavyHaptic();
    props.onLog();
  };
  const currentSetName = row !== null ? setNames[row] ?? `Set ${row + 1}` : null;
  const lastValue = lastRows.length ? lastRows[Math.max(0, lastFocus)] : null;
  // The newest logged set, for the rest screen's confirmation strip.
  const newest = sets.map((set, index) => ({ set, index })).filter(({ set }) => isLoggedSet(set))
    .sort((a, b) => (a.set.performedAt ?? "").localeCompare(b.set.performedAt ?? "") || a.index - b.index).at(-1) ?? null;

  return (
    <View style={[styles.wrap, fill && styles.fill]} onLayout={fill ? (event) => {
      const { width: w, height: h } = event.nativeEvent.layout;
      setArea((now) => now && now.width === w && now.height === h ? now : { width: w, height: h });
    } : undefined}>
      <View style={styles.pills} onLayout={(event) => {
        const h = Math.round(event.nativeEvent.layout.height);
        setPillsHeight((now) => now === h ? now : h);
      }}>
        {sets.map((set, index) => {
          if (isLoggedSet(set)) {
            const open = editing && index === row;
            return <Pressable key={index} accessibilityRole="button" accessibilityLabel={`${setNames[index]}: ${formatLoad(Number(set.weight))} × ${set.reps}. ${open ? "Being edited" : "Edit"}`}
              hitSlop={{ top: 0, bottom: 6, left: 4, right: 4 }} disabled={disabled || !props.onEditSet} onPress={() => open ? props.onCancelEdit?.() : props.onEditSet?.(index)}
              style={pressableFeedback([styles.pill, open ? styles.pillCurrent : styles.pillDone])}>
              {open ? null : <Check size={13} color={palette.muted} />}
              <Body style={open ? [styles.pillText, styles.pillCurrentText] : styles.pillDoneText}>{open ? setNames[index] : `${formatLoad(Number(set.weight))} × ${set.reps}`}</Body>
            </Pressable>;
          }
          const current = index === row && !resting;
          return <View key={index} style={[styles.pill, current && styles.pillCurrent]}>
            <Body style={[styles.pillText, current && styles.pillCurrentText]}>{setNames[index]}</Body>
          </View>;
        })}
        {editing ? null : adding ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="Add a set at the end" disabled={disabled} onPress={() => { setAdding(false); props.onAddSet(false); }}
            style={pressableFeedback([styles.pill, styles.pillAdd])}>
            <Plus size={13} color={palette.ink} /><Body style={styles.pillAddText}>Set</Body>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Add a warm-up as the next set" disabled={disabled} onPress={() => { setAdding(false); props.onAddSet(true); }}
            style={pressableFeedback([styles.pill, styles.pillAdd])}>
            <Plus size={13} color={palette.ink} /><Body style={styles.pillAddText}>Warm-up</Body>
          </Pressable>
        </> : <Pressable accessibilityRole="button" accessibilityLabel="Add a set or a warm-up" disabled={disabled} onPress={() => setAdding(true)}
          hitSlop={{ top: 0, bottom: 6, left: 4, right: 4 }} style={pressableFeedback([styles.pill, styles.pillPlus])}>
          <Plus size={15} color={palette.muted} />
        </Pressable>}
      </View>
      {isIron && props.lastTime && (!ironPlan || ironPlan.lastTime) ? <Pressable accessibilityRole={props.onLastTimePress ? "button" : undefined}
        accessibilityLabel={`Last time ${lastValue ?? ""}, ${props.lastTime.ago}${props.toBeat ? `. To beat ${props.toBeat}` : ""}`}
        accessibilityHint={props.onLastTimePress ? "Shows every session of this exercise" : undefined}
        disabled={!props.onLastTimePress} onPress={props.onLastTimePress} hitSlop={{ top: 6, bottom: 6, left: 0, right: 0 }}
        style={pressableFeedback(styles.ironLast)}>
        <View style={styles.ironLastSide}>
          <Body style={styles.ironLastLabel}>Last time</Body>
          <Body style={styles.ironLastValue}>{lastValue ?? "—"}</Body>
        </View>
        <View style={styles.ironLastEnd}>
          {props.toBeat ? <View style={styles.ironLastSide}>
            <Body style={styles.ironLastLabel}>To beat</Body>
            <Body style={[styles.ironLastValue, styles.ironToBeat]}>{props.toBeat}</Body>
          </View> : <Body style={styles.ironLastLabel}>{props.lastTime.ago}</Body>}
          {props.onLastTimePress ? <ChevronRight size={16} color={palette.muted} /> : null}
        </View>
      </Pressable> : null}
      {!isIron && props.lastTime ? <Pressable accessibilityRole={props.onLastTimePress ? "button" : undefined}
        accessibilityLabel={`Last time, ${props.lastTime.ago}: ${props.lastTime.sets.map((text, index) => `set ${index + 1} ${text}`).join(", ")}`}
        accessibilityHint={props.onLastTimePress ? "Shows every session of this exercise" : undefined}
        disabled={!props.onLastTimePress} onPress={props.onLastTimePress} style={pressableFeedback(styles.last)}>
        <Body style={styles.lastLabel}>LAST TIME <Body style={styles.lastAgo}>· {props.lastTime.ago}{props.onLastTimePress ? " · all ›" : ""}</Body></Body>
        {props.lastTime.sets.map((text, index) => {
          if (plan?.lastTime === "compact" && index !== lastFocus) return null;
          const now = index === workingOrdinal;
          const passed = workingOrdinal !== null ? index < workingOrdinal : row === null;
          return <View key={index} style={[styles.lastRow, now && styles.lastRowNow, passed && styles.lastRowPassed]}>
            <Body style={[styles.lastRowSet, now && styles.lastRowTextNow]}>Set {index + 1}</Body>
            <Body style={[styles.lastRowValue, now && styles.lastRowTextNow]}>{text}</Body>
          </View>;
        })}
      </Pressable> : null}

      {(props.onNote || props.machine) && (!layout || layout.noteRow) ? <View style={styles.noteRow}>
        {props.onNote ? <Pressable accessibilityRole="button" accessibilityLabel={props.note?.trim() ? `Note: ${props.note.trim()}. Edit note` : "Add a note"} disabled={disabled}
          onPress={props.onNote} style={pressableFeedback(styles.note)}>
          {props.note?.trim() ? null : <Plus size={14} color={palette.muted} />}
          <Body numberOfLines={1} style={[styles.noteText, Boolean(props.note?.trim()) && styles.noteTextFilled]}>{props.note?.trim() || "Add note"}</Body>
        </Pressable> : null}
        {props.machine ? <Pressable accessibilityRole="button" accessibilityLabel={`Machine: ${props.machine.label}. Change machine`} disabled={disabled}
          onPress={props.machine.onPress} style={pressableFeedback([styles.note, styles.machine])}>
          <Settings2 size={13} color={palette.muted} />
          <Body numberOfLines={1} style={styles.noteText}>{props.machine.label}</Body>
        </Pressable> : null}
      </View> : null}

      {rest && isIron && newest ? <View accessible accessibilityLabel={`Set ${newest.index + 1} logged, ${formatLoad(Number(newest.set.weight))} ${spokenUnit(weightCaption)}, ${newest.set.reps} reps`} style={styles.ironLogged}>
        <Check size={16} color={palette.accent} strokeWidth={2.6} />
        <Body numberOfLines={1} style={styles.ironLoggedText}>{`${setNames[newest.index] ?? "Set"} · ${formatLoad(Number(newest.set.weight))} × ${newest.set.reps} logged`}</Body>
        {Number(newest.set.weight) > 0 && Number(newest.set.reps) > 0 ? <Body style={styles.ironLoggedE1RM}>{`e1RM ${formatLoad(Math.round(calculateEstimated1RM(Number(newest.set.weight), Number(newest.set.reps))))}`}</Body> : null}
      </View> : null}
      {rest ? isIron ? <IronRestRing rest={rest} caption={restCaption} disabled={disabled} onAddSet={() => props.onAddSet(false)} onEnd={props.onEndExercise} onAdjust={props.onAdjustRest} />
        : <RestWatch rest={rest} caption={restCaption} disabled={disabled} onAddSet={() => props.onAddSet(false)} onEnd={props.onEndExercise} onAdjust={props.onAdjustRest} /> : null}
      {rest ? null : <View accessibilityLiveRegion="polite" style={[styles.hero, fill && styles.heroFill, layout && styles.heroPlanned]}>
        {row === null ? <View style={styles.heroBlock}>
          <Body style={styles.heroDone}>{status ?? `${loggedCount} ${loggedCount === 1 ? "set" : "sets"} logged`}</Body>
        </View> : <View style={styles.heroBlock}>
          {props.loadGhost && showGhost ? <FlowLoadGhost visual={props.loadGhost} load={settledLoad.current} maxHeight={layout?.ghostHeight}
            dimmed={activeRing === "weight" || coasting.current === "weight"} /> : null}
          {editing ? <Body style={styles.heroCaption}>Fixing {setNames[row ?? 0]?.toLowerCase()}</Body> : null}
          <View style={styles.heroValues}>
          {(["weight", "reps"] as const).map((ring, index) => {
            const text = ring === "weight" ? formatLoad(weight) : String(reps);
            const sized = layout ? { fontSize: layout.numberSize, lineHeight: layout.numberLineHeight } : null;
            const numberStyle = [styles.heroNumber, fill && styles.heroNumberFill, sized, activeRing && activeRing !== ring && styles.heroDimmed];
            return [index ? <Body key="times" style={[styles.heroTimes, fill && styles.heroTimesFill,
              layout && { fontSize: layout.timesSize, lineHeight: layout.numberLineHeight }]}>×</Body> : null,
              <View key={ring} style={styles.heroBlock}>
                {typing?.ring === ring ? numberField(ring, [...numberStyle, styles.heroInput], ring === "reps" ? "Reps" : `Weight in ${weightCaption}`)
                  : <Pressable accessibilityRole="button" accessibilityLabel={ring === "reps" ? `${reps} reps. Type reps` : `${text} ${isIron ? spokenUnit(weightCaption) : weightCaption}. Type a weight`}
                    disabled={!turning} onPress={() => setTyping({ ring, text })}>
                    {isIron ? <RollingText text={text} value={ring === "reps" ? reps : weight} style={numberStyle} maxFontSizeMultiplier={ironNumberScaleCap} />
                      : <Body style={numberStyle}>{text}</Body>}
                  </Pressable>}
                <Body style={styles.heroCaption}>{ring === "reps" ? "reps" : weightCaption}</Body>
              </View>];
          })}
          </View>
          {editing ? <View style={styles.links}>
            <Pressable accessibilityRole="button" disabled={disabled} onPress={props.onUnlog} style={pressableFeedback(styles.link)}>
              <Body style={styles.linkText}>Not done</Body>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={disabled} onPress={props.onCancelEdit} style={pressableFeedback(styles.link)}>
              <Body style={styles.linkText}>Cancel</Body>
            </Pressable>
          </View> : null}
        </View>}
      </View>}

      {showStep && stepOpen ? <View accessibilityLabel="Weight step" style={styles.steps}>
        {steps.map((step) => <Pressable key={step} accessibilityRole="button" accessibilityState={{ selected: step === weightStep }}
          accessibilityLabel={`Step ${formatLoad(step)} ${weightCaption}`} onPress={() => { props.onStepChange?.(step); setStepOpen(false); }}
          style={pressableFeedback([styles.pill, styles.stepPill, step === weightStep && styles.pillCurrent])}>
          <Body style={[styles.pillText, step === weightStep && styles.pillCurrentText]}>{formatLoad(step)}</Body>
        </Pressable>)}
        {typing?.ring === "step" ? numberField("step", [styles.pill, styles.stepPill, styles.stepInput], "Type a step")
          : <Pressable accessibilityRole="button" accessibilityLabel="Type another step" onPress={() => setTyping({ ring: "step", text: "" })}
            style={pressableFeedback([styles.pill, styles.stepPill])}>
            <Body style={styles.pillText}>Other</Body>
          </Pressable>}
      </View> : null}

      {rest && isIron ? <View style={styles.ironRestActions}>
        {props.onAdjustRest ? <View style={styles.ironNudges}>
          {[-15, 15].map((delta) => <Pressable key={delta} accessibilityRole="button" accessibilityLabel={delta < 0 ? "15 seconds less rest" : "15 seconds more rest"} disabled={disabled}
            onPress={() => { tickHaptic(); props.onAdjustRest?.(Math.max(0, Math.round(rest.remaining) + delta)); }} style={pressableFeedback(styles.ironNudge)}>
            <Body style={styles.ironNudgeText}>{delta < 0 ? "−15" : "+15"}</Body>
          </Pressable>)}
        </View> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Skip rest" disabled={disabled} onPress={props.onSkipRest} style={pressableFeedback(styles.ironLogButton)}>
          <Body style={styles.ironLogText}>Skip</Body>
        </Pressable>
      </View> : rest ? <Pressable accessibilityRole="button" accessibilityLabel="Skip rest" disabled={disabled} onPress={props.onSkipRest} style={pressableFeedback(styles.skip)}>
        <Body style={styles.skipText}>Skip rest</Body>
      </Pressable> : <View
        ref={dialRef}
        style={[styles.dial, layout && { width: layout.dialWidth, alignSelf: "center" }, { height: layout ? layout.dialHeight : scale ? frameHeight * scale : frameHeight }, disabled && styles.disabled]}
        onLayout={(event) => setWidth(Math.max(1, event.nativeEvent.layout.width))}
        onStartShouldSetResponder={(event) => {
          if (!turning) return false;
          const point = framePoint(event);
          return Boolean(point && ringAt(point.x, point.y));
        }}
        onResponderTerminationRequest={() => false}
        onResponderGrant={grab}
        onResponderMove={turn}
        onResponderRelease={release}
        onResponderTerminate={release}
      >
        {width ? (
          <Svg width={width} height={frameHeight * scale} viewBox={`0 0 ${frameWidth} ${frameHeight}`} pointerEvents="none">
            <Defs>
              <LinearGradient id="flowDialFade" x1="0" y1={String(cy)} x2="0" y2={String(cy + 48)} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={fill ? palette.background : palette.surface} stopOpacity={0} />
                <Stop offset="1" stopColor={fill ? palette.background : palette.surface} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            {turning ? ringOrder.map((ring) => {
              const { r0, r1 } = flowDial.rings[ring];
              return <Path key={ring} d={ringPath(r0, r1)} fillRule="evenodd" fill={activeRing === ring ? palette.border : palette.surfaceAlt} />;
            }) : <Path d={ringPath(flowDial.rings.reps.r0, flowDial.rings.weight.r1)} fillRule="evenodd" fill={palette.surfaceAlt} />}
            {turning ? [...ringMarks("weight"), ...ringMarks("reps")] : null}
            {turning ? <Polygon points={`${cx - 6},4 ${cx + 6},4 ${cx},13`} fill={isIron ? palette.accent : palette.ink} /> : null}
            {hold > 0 && !isIron ? <Circle cx={cx} cy={cy} r={holdRadius} fill="none" stroke={palette.ink} strokeWidth={4} strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * holdRadius}`} strokeDashoffset={2 * Math.PI * holdRadius * (1 - hold)} transform={`rotate(-90 ${cx} ${cy})`} /> : null}
            <Rect x={0} y={cy} width={frameWidth} height={frameHeight - cy} fill="url(#flowDialFade)" />
          </Svg>
        ) : null}
        {width && turning ? ringOrder.map((ring) => {
          // Screen readers adjust each ring by a step; touches pass through to the dial.
          const size = 64 * scale;
          return <View key={ring} pointerEvents="none" accessible accessibilityRole="adjustable" accessibilityLabel={ring === "reps" ? "Reps" : `Weight in ${weightCaption}`}
            accessibilityValue={{ text: ring === "reps" ? `${reps} reps` : `${formatLoad(weight)} ${weightCaption}` }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(event) => nudge(ring, event.nativeEvent.actionName === "increment" ? 1 : -1)}
            style={[styles.ringTarget, { left: (cx * scale) - size / 2, top: (cy - flowDial.rings[ring].r1 + 4) * scale, width: size, height: size }]} />;
        }) : null}
        {width && showStep && !isIron ? <Pressable accessibilityRole="button" accessibilityLabel={`Weight step ${formatLoad(weightStep)} ${weightCaption}. Change step`}
          accessibilityState={{ expanded: stepOpen }} hitSlop={6} onPress={() => setStepOpen((open) => !open)}
          style={pressableFeedback([styles.stepChip, { left: (cx + 14) * scale }, stepOpen && styles.stepChipOpen])}>
          <Body style={[styles.stepChipText, stepOpen && styles.pillCurrentText]}>±{formatLoad(weightStep)}</Body>
        </Pressable> : null}
        {width && isIron ? (
          // Iron: LOG SET under the dial logs, so the hub is the weight step instead.
          <Pressable accessibilityRole="button" accessibilityLabel={`Weight step ${formatLoad(weightStep)} ${spokenUnit(weightCaption)}. Change step`}
            accessibilityState={{ expanded: stepOpen, disabled: !showStep }} disabled={!showStep} onPress={() => setStepOpen((open) => !open)}
            style={pressableFeedback([styles.hub, styles.ironHub, stepOpen && styles.ironHubOpen, { left: (cx - hub) * scale, top: (cy - hub) * scale, width: hub * 2 * scale, height: hub * 2 * scale, borderRadius: hub * scale }])}>
            <Body style={styles.ironHubLabel}>Step</Body>
            <Body style={[styles.ironHubText, stepOpen && styles.pillCurrentText]}>{showStep ? `±${formatLoad(weightStep)}` : "…"}</Body>
          </Pressable>
        ) : width ? (
          <Pressable accessibilityRole="button" accessibilityLabel={hubAccessibility} disabled={disabled || !onHub} onPress={onHub}
            onLongPress={canHold ? () => { endHold(); confirmHaptic(); props.onLogLast?.(); } : undefined} delayLongPress={holdMs}
            onPressIn={canHold ? startHold : undefined} onPressOut={canHold ? endHold : undefined}
            accessibilityActions={canHold ? [{ name: "longpress", label: "Log as the last set" }] : undefined}
            onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === "longpress") props.onLogLast?.(); }}
            style={pressableFeedback([styles.hub, { left: (cx - hub) * scale, top: (cy - hub) * scale, width: hub * 2 * scale, height: hub * 2 * scale, borderRadius: hub * scale }])}>
            <Body style={styles.hubText}>{hubLabel}</Body>
          </Pressable>
        ) : null}
      </View>}
      {isIron && !rest ? <View style={styles.ironFooter}>
        {props.nextLabel && !editing ? <Body numberOfLines={1} style={styles.ironNext}>{`Next · ${props.nextLabel}`}</Body> : null}
        <Pressable accessibilityRole="button" disabled={disabled || row === null}
          accessibilityLabel={editing ? `Save ${currentSetName ?? "set"}, ${formatLoad(weight)} ${spokenUnit(weightCaption)}, ${reps} reps`
            : row !== null ? `Log ${currentSetName ?? "set"}, ${formatLoad(weight)} ${spokenUnit(weightCaption)}, ${reps} reps` : status ?? "Saving"}
          accessibilityHint={canHold ? "Hold to log it as the last set" : undefined}
          onPress={row === null ? undefined : editing ? props.onLog : ironLog}
          onLongPress={canHold ? () => { heavyHaptic(); props.onLogLast?.(); } : undefined} delayLongPress={holdMs}
          accessibilityActions={canHold ? [{ name: "longpress", label: "Log as the last set" }] : undefined}
          onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === "longpress") props.onLogLast?.(); }}
          style={pressableFeedback([styles.ironLogButton, (disabled || row === null) && styles.disabled])}>
          <Body numberOfLines={1} style={styles.ironLogText}>{editing ? `Save ${currentSetName ?? "set"}` : row !== null ? `Log ${currentSetName ?? "set"}` : status ?? "Saving…"}</Body>
        </Pressable>
      </View> : null}
    </View>
  );
}

/**
 * Iron's rest screen: one thick ring that drains as the rest runs out, the countdown
 * in the middle, and the same winding gesture as the classic watch.
 */
function IronRestRing({ rest, caption, disabled, onAddSet, onEnd, onAdjust }: {
  rest: FlowRest; caption: string; disabled: boolean; onAddSet: () => void; onEnd?: () => void; onAdjust?: (seconds: number) => void;
}) {
  const { palette, styles } = useStyles();
  const [size, setSize] = useState(0);
  const [winding, setWinding] = useState<number | null>(null);
  const wind = useRef<{ last: number; seconds: number; min: number; max: number } | null>(null);
  const warned = useRef(false);
  const shown = winding ?? Math.max(0, rest.remaining);
  useEffect(() => {
    if (rest.remaining > 10) warned.current = false;
    else if (rest.remaining > 0 && !warned.current) { warned.current = true; warningHaptic(); }
  }, [rest.remaining]);
  const radius = 88, stroke = 10, circumference = 2 * Math.PI * radius;
  const fraction = Math.max(0, Math.min(1, shown / Math.max(1, rest.total)));

  function facePoint(event: GestureResponderEvent) {
    const native = event.nativeEvent as unknown as Record<string, any>;
    if (typeof native.locationX !== "number" || typeof native.locationY !== "number" || !size) return null;
    const x = native.locationX * 200 / size, y = native.locationY * 200 / size;
    return { radius: Math.hypot(x - 100, y - 100), angle: Math.atan2(x - 100, 100 - y) * 180 / Math.PI };
  }

  return (
    <View style={styles.watchArea} onLayout={(event) => setSize(Math.min(280, event.nativeEvent.layout.width, event.nativeEvent.layout.height))}>
      {size ? <View accessibilityLiveRegion="polite" style={{ width: size, height: size }}
        onStartShouldSetResponder={(event) => {
          if (disabled || !onAdjust) return false;
          const point = facePoint(event);
          return Boolean(point && point.radius >= 66 && point.radius <= 112);
        }}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          const point = facePoint(event);
          if (!point) return;
          const elapsed = Math.max(0, rest.total - rest.remaining);
          wind.current = { last: point.angle, seconds: Math.max(0, rest.remaining), min: Math.max(0, restLimits.min - elapsed), max: Math.max(0, restLimits.max - elapsed) };
          setWinding(wind.current.seconds);
        }}
        onResponderMove={(event) => {
          const current = wind.current, point = facePoint(event);
          if (!current || !point) return;
          const before = current.seconds;
          current.seconds = Math.max(current.min, Math.min(current.max, current.seconds + angleDelta(current.last, point.angle) / 6 * secondsPerTick));
          current.last = point.angle;
          if (Math.ceil(current.seconds / 5) !== Math.ceil(before / 5)) tickHaptic();
          setWinding(current.seconds);
        }}
        onResponderRelease={() => { const current = wind.current; wind.current = null; setWinding(null); if (current) onAdjust?.(Math.round(current.seconds / 5) * 5); }}
        onResponderTerminate={() => { const current = wind.current; wind.current = null; setWinding(null); if (current) onAdjust?.(Math.round(current.seconds / 5) * 5); }}
        accessible accessibilityRole={onAdjust ? "adjustable" : undefined} accessibilityLabel="Rest"
        accessibilityValue={{ text: `${spokenDuration(shown)} remaining` }}
        accessibilityActions={onAdjust ? [{ name: "increment" }, { name: "decrement" }] : undefined}
        onAccessibilityAction={(event) => onAdjust?.(Math.max(0, Math.round(rest.remaining) + (event.nativeEvent.actionName === "increment" ? 15 : -15)))}>
        <Svg width={size} height={size} viewBox="0 0 200 200" pointerEvents="none">
          <Circle cx={100} cy={100} r={radius} fill="none" stroke={palette.surfaceAlt} strokeWidth={stroke} />
          <Circle cx={100} cy={100} r={radius} fill="none" stroke={palette.action} strokeWidth={stroke} strokeLinecap="butt"
            strokeDasharray={`${circumference}`} strokeDashoffset={circumference * (1 - fraction)} transform="rotate(-90 100 100)" />
        </Svg>
        <View style={styles.watchCenter} pointerEvents="box-none">
          <Body maxFontSizeMultiplier={ironNumberScaleCap} style={styles.ironRestTime}>{restClock(shown)}</Body>
          <Body style={styles.ironNextRest}>{caption}</Body>
          {rest.canAddSet ? <Pressable accessibilityRole="button" disabled={disabled} onPress={onAddSet} style={pressableFeedback(styles.link)}>
            <Body style={styles.linkText}>Add a set</Body>
          </Pressable> : rest.canEnd && onEnd ? <Pressable accessibilityRole="button" disabled={disabled} onPress={onEnd} style={pressableFeedback(styles.link)}>
            <Body style={styles.linkText}>Make that the last set</Body>
          </Pressable> : null}
        </View>
      </View> : null}
      {onAdjust && size ? <Body style={styles.watchHint}>{winding === null ? "Turn the ring to change the rest" : "Let go to set"}</Body> : null}
    </View>
  );
}

/**
 * Rest as a kitchen timer: the face is three minutes, one tick per three seconds,
 * lit while that time remains. Past three minutes the ring goes round again: an
 * inner row lights from 12 o'clock for the time beyond. Winding the ring clockwise
 * adds time and anticlockwise takes it away, keeping the whole rest within 1:30 to
 * 5:00, ticking as it goes; letting go snaps to five seconds.
 */
function RestWatch({ rest, caption, disabled, onAddSet, onEnd, onAdjust }: {
  rest: FlowRest; caption: string; disabled: boolean; onAddSet: () => void; onEnd?: () => void; onAdjust?: (seconds: number) => void;
}) {
  const { palette, styles } = useStyles();
  const [size, setSize] = useState(0);
  const [winding, setWinding] = useState<number | null>(null);
  const faceRef = useRef<View>(null);
  const wind = useRef<{ last: number; seconds: number; min: number; max: number } | null>(null);
  const shown = winding ?? Math.max(0, rest.remaining);
  const lit = Math.ceil(Math.min(restFaceSeconds, shown) / secondsPerTick);
  const lapLit = Math.ceil(Math.max(0, shown - restFaceSeconds) / secondsPerTick);
  const ticks = Array.from({ length: watchTicks }, (_, index) => {
    const major = index % 5 === 0;
    const inner = dialPointOn(major ? 84 : 87, index * 6), outer = dialPointOn(96, index * 6);
    return <Line key={index} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} stroke={index < lit ? palette.ink : palette.border}
      strokeWidth={major ? 2.4 : 1.4} strokeLinecap="round" />;
  });
  const lapTicks = Array.from({ length: lapLit }, (_, index) => {
    const major = index % 5 === 0;
    const inner = dialPointOn(major ? 68 : 71, index * 6), outer = dialPointOn(79, index * 6);
    return <Line key={`lap-${index}`} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} stroke={palette.ink}
      strokeWidth={major ? 2.4 : 1.4} strokeLinecap="round" />;
  });

  function facePoint(event: GestureResponderEvent) {
    const native = event.nativeEvent as unknown as Record<string, any>;
    const node = faceRef.current as unknown as { getBoundingClientRect?: () => { left: number; top: number } } | null;
    let point: { x: number; y: number } | null = null;
    if (Platform.OS === "web" && node?.getBoundingClientRect) {
      const touch = native.touches?.[0] ?? native.changedTouches?.[0];
      const clientX = touch?.clientX ?? native.clientX;
      const clientY = touch?.clientY ?? native.clientY;
      if (typeof clientX === "number" && typeof clientY === "number") {
        const rect = node.getBoundingClientRect();
        point = { x: clientX - rect.left, y: clientY - rect.top };
      }
    }
    if (!point && typeof native.locationX === "number" && typeof native.locationY === "number") point = { x: native.locationX, y: native.locationY };
    if (!point || !size) return null;
    const x = point.x * 200 / size, y = point.y * 200 / size;
    return { radius: Math.hypot(x - 100, y - 100), angle: Math.atan2(x - 100, 100 - y) * 180 / Math.PI };
  }

  function turn(event: GestureResponderEvent) {
    const current = wind.current;
    const point = facePoint(event);
    if (!current || !point) return;
    const before = current.seconds;
    current.seconds = Math.max(current.min, Math.min(current.max, current.seconds + angleDelta(current.last, point.angle) / 6 * secondsPerTick));
    current.last = point.angle;
    // A firmer tap when the ring starts or ends its second turn.
    if ((before > restFaceSeconds) !== (current.seconds > restFaceSeconds)) confirmHaptic();
    else if (Math.ceil(current.seconds / secondsPerTick) !== Math.ceil(before / secondsPerTick)) tickHaptic();
    setWinding(current.seconds);
  }

  function letGo() {
    const current = wind.current;
    wind.current = null;
    if (!current) return;
    const seconds = Math.round(current.seconds / 5) * 5;
    setWinding(null);
    onAdjust?.(seconds);
  }

  return (
    <View style={styles.watchArea} onLayout={(event) => setSize(Math.min(300, event.nativeEvent.layout.width, event.nativeEvent.layout.height))}>
      {size ? <View ref={faceRef} accessibilityLiveRegion="polite" style={[{ width: size, height: size }, styles.watchFace]}
        onStartShouldSetResponder={(event) => {
          if (disabled || !onAdjust) return false;
          // The ring winds; the middle stays free for its text and links.
          const point = facePoint(event);
          return Boolean(point && point.radius >= 62 && point.radius <= 112);
        }}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          const point = facePoint(event);
          if (!point) return;
          const elapsed = Math.max(0, rest.total - rest.remaining);
          wind.current = { last: point.angle, seconds: Math.max(0, rest.remaining),
            min: Math.max(0, restLimits.min - elapsed), max: Math.max(0, restLimits.max - elapsed) };
          setWinding(wind.current.seconds);
        }}
        onResponderMove={turn}
        onResponderRelease={letGo}
        onResponderTerminate={letGo}
        accessible={Boolean(onAdjust)}
        accessibilityRole="adjustable"
        accessibilityLabel="Rest remaining"
        accessibilityValue={{ text: formatRest(Math.round(shown)) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => onAdjust?.(Math.max(0, Math.round(rest.remaining) + (event.nativeEvent.actionName === "increment" ? 15 : -15)))}
      >
        <Svg width={size} height={size} viewBox="0 0 200 200" pointerEvents="none">{ticks}{lapTicks}</Svg>
        <View style={styles.watchCenter} pointerEvents="box-none">
          <Body style={styles.watchTime}>{formatRest(Math.round(shown))}</Body>
          <Body style={styles.heroCaption}>{caption}</Body>
          {rest.canAddSet ? <Pressable accessibilityRole="button" disabled={disabled} onPress={onAddSet} style={pressableFeedback(styles.link)}>
            <Body style={styles.linkText}>Add a set</Body>
          </Pressable> : rest.canEnd && onEnd ? <Pressable accessibilityRole="button" disabled={disabled} onPress={onEnd} style={pressableFeedback(styles.link)}>
            <Body style={styles.linkText}>Make that the last set</Body>
          </Pressable> : null}
        </View>
      </View> : null}
      {onAdjust && size ? <Body style={styles.watchHint}>{winding === null ? "Turn the ring to change the rest" : "Let go to set"}</Body> : null}
    </View>
  );
}

function dialPointOn(radius: number, degrees: number) {
  const angle = degrees * Math.PI / 180;
  return { x: 100 + radius * Math.sin(angle), y: 100 - radius * Math.cos(angle) };
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  wrap: { gap: spacing.md },
  fill: { flex: 1 },
  pills: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: spacing.sm },
  pill: { minHeight: 36, paddingHorizontal: spacing.lg, borderRadius: 999, borderWidth: 1, borderColor: palette.border, flexDirection: "row", alignItems: "center", gap: 4, ...iron({ borderRadius: ironMetrics.chipRadius, paddingHorizontal: spacing.md }) },
  pillCurrent: { backgroundColor: ironOr(palette.ink, palette.action), borderColor: ironOr(palette.ink, palette.action) },
  pillDone: { backgroundColor: palette.surfaceAlt, borderColor: palette.surfaceAlt },
  pillText: { color: palette.muted, fontSize: 13, fontWeight: "700", ...iron({ ...ironType.label, fontSize: 15, lineHeight: 18 }) },
  pillCurrentText: { color: ironOr(palette.background, palette.onAction) },
  pillDoneText: { color: palette.muted, fontSize: 13, fontWeight: "700", ...iron({ color: palette.ink, ...ironFont.demi, fontSize: 16, lineHeight: 18, fontVariant: ["tabular-nums" as const] }) },
  pillPlus: { paddingHorizontal: spacing.md, borderStyle: "dashed" },
  pillAdd: { borderStyle: "dashed", paddingHorizontal: spacing.md },
  pillAddText: { color: palette.ink, fontSize: 13, fontWeight: "700" },
  last: { alignSelf: "center", width: 240, maxWidth: "100%", gap: 2 },
  lastLabel: { color: palette.muted, fontSize: 11, lineHeight: 14, fontWeight: "700", letterSpacing: 0.8, textAlign: "center", marginBottom: 4 },
  lastAgo: { color: palette.muted, fontSize: 11, lineHeight: 14, fontWeight: "500", letterSpacing: 0 },
  lastRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", height: 30, paddingHorizontal: spacing.md, borderRadius: 8, borderWidth: 1, borderColor: "transparent" },
  lastRowNow: { borderColor: palette.border, backgroundColor: palette.surfaceAlt },
  lastRowPassed: { opacity: 0.4 },
  lastRowSet: { color: palette.muted, fontSize: 13, fontWeight: "600" },
  lastRowValue: { color: palette.muted, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  lastRowTextNow: { color: palette.ink, fontWeight: "700" },
  hero: { minHeight: 112, alignItems: "center", justifyContent: "center" },
  heroFill: { flex: 1 },
  heroPlanned: { minHeight: 0, overflow: "hidden" },
  heroValues: { flexDirection: "row", alignItems: "flex-start", justifyContent: "center", gap: spacing.md },
  heroBlock: { alignItems: "center" },
  heroNumber: { color: palette.ink, fontSize: 56, lineHeight: 62, fontWeight: "800", letterSpacing: -1.5, fontVariant: ["tabular-nums"], ...iron({ ...ironFont.heavy, letterSpacing: 0 }) },
  heroNumberFill: { fontSize: 68, lineHeight: 74, ...iron({ fontSize: ironType.hero.fontSize, lineHeight: ironType.hero.lineHeight }) },
  heroDimmed: { color: palette.muted },
  heroTimes: { color: palette.muted, fontSize: 32, lineHeight: 62 },
  heroTimesFill: { lineHeight: 74 },
  heroDone: { color: palette.ink, fontSize: 24, lineHeight: 30, fontWeight: "800", textAlign: "center" },
  heroCaption: { color: palette.muted, fontSize: 13, lineHeight: 17, ...iron({ ...ironType.label, lineHeight: 18 }) },
  heroInput: { minWidth: 96, textAlign: "center", padding: 0, borderBottomWidth: 2, borderColor: palette.ink },
  steps: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: spacing.xs },
  stepPill: { minHeight: 32, paddingHorizontal: spacing.md, justifyContent: "center" },
  stepInput: { width: 72, color: palette.ink, fontSize: 13, fontWeight: "700", textAlign: "center" },
  stepChip: { position: "absolute", top: 0, minHeight: 24, paddingHorizontal: 9, borderRadius: 999, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.background, justifyContent: "center" },
  stepChipOpen: { backgroundColor: ironOr(palette.ink, palette.action), borderColor: ironOr(palette.ink, palette.action) },
  stepChipText: { color: palette.ink, fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] },
  links: { flexDirection: "row", justifyContent: "center", gap: spacing.md, marginTop: spacing.xs },
  link: { minHeight: 36, justifyContent: "center", paddingHorizontal: spacing.sm },
  linkText: { color: palette.ink, fontSize: 13, fontWeight: "700", textDecorationLine: "underline" },
  dial: {
    width: "100%", position: "relative",
    ...(Platform.OS === "web" ? { touchAction: "none", userSelect: "none", cursor: "grab" } as object : {})
  },
  disabled: { opacity: 0.5 },
  hub: { position: "absolute", backgroundColor: palette.action, alignItems: "center", justifyContent: "center" },
  hubText: { color: palette.onAction, fontSize: 17, fontWeight: "900" },
  ringTarget: { position: "absolute", backgroundColor: "transparent" },
  // One line always: a long note or machine name shortens instead of wrapping.
  noteRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: spacing.xs, marginTop: spacing.xs, height: 36 },
  note: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 36, flexShrink: 1, paddingHorizontal: spacing.md },
  machine: { borderRadius: isIron ? ironMetrics.chipRadius : 999, backgroundColor: palette.surfaceAlt, minHeight: 30, maxWidth: "48%", flexShrink: 0 },
  noteText: { color: palette.muted, fontSize: 13, fontWeight: "600", flexShrink: 1 },
  ironLast: { height: 30, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  ironLastSide: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  ironLastLabel: { color: palette.muted, ...ironType.label },
  ironLastValue: { color: palette.ink, ...ironType.rowValue },
  ironLastEnd: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  ironToBeat: { color: palette.accent },
  ironHub: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  ironHubOpen: { backgroundColor: palette.ink, borderColor: palette.ink },
  ironHubLabel: { color: palette.muted, ...ironType.label, fontSize: 11, lineHeight: 13 },
  ironHubText: { color: palette.ink, ...ironFont.bold, fontSize: 20, lineHeight: 22, fontVariant: ["tabular-nums"] },
  ironFooter: { gap: 8 },
  ironNext: { color: palette.muted, ...ironType.label, lineHeight: 20, textAlign: "center" },
  ironLogButton: { height: ironMetrics.heroButton, borderRadius: ironMetrics.radius, backgroundColor: palette.action, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg },
  ironLogText: { color: palette.onAction, ...ironType.button, fontSize: 24, lineHeight: 28 },
  ironLogged: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 36, borderBottomWidth: 1, borderBottomColor: palette.border },
  ironLoggedText: { flex: 1, minWidth: 0, color: palette.ink, ...ironType.label, fontSize: 15, lineHeight: 18 },
  ironLoggedE1RM: { color: palette.muted, ...ironType.label, fontSize: 15, lineHeight: 18 },
  ironRestTime: { color: palette.ink, ...ironFont.heavy, fontSize: 72, lineHeight: 80, fontVariant: ["tabular-nums"] },
  ironNextRest: { color: palette.muted, ...ironType.label },
  ironRestActions: { gap: spacing.sm, marginBottom: spacing.xs },
  ironNudges: { flexDirection: "row", gap: spacing.sm },
  ironNudge: { flex: 1, minHeight: 48, borderRadius: ironMetrics.radius, borderWidth: 1, borderColor: palette.border, alignItems: "center", justifyContent: "center" },
  ironNudgeText: { color: palette.ink, ...ironFont.bold, fontSize: 20, lineHeight: 24, fontVariant: ["tabular-nums"] },
  noteTextFilled: { color: palette.ink, fontWeight: "500" },
  watchArea: { flex: 1, alignItems: "center", justifyContent: "center" },
  watchFace: Platform.OS === "web" ? { touchAction: "none", userSelect: "none", cursor: "grab" } as object : {},
  watchHint: { color: palette.muted, fontSize: 12, marginTop: spacing.xs },
  watchCenter: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 2 },
  watchTime: { color: palette.ink, fontSize: 54, lineHeight: 60, fontWeight: "800", letterSpacing: -1.5, fontVariant: ["tabular-nums"] },
  skip: { minHeight: 56, borderRadius: 999, backgroundColor: palette.action, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  skipText: { color: palette.onAction, fontSize: 17, fontWeight: "900" }
}));
