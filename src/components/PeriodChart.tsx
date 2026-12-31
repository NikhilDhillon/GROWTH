import { useState } from "react";
import { type LayoutChangeEvent, type GestureResponderEvent, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";

import { hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";

/** `at` places a point by its date, from 0 (the period's first day) to 1 (its last). Without it, points sit evenly. */
export type PeriodPoint = { label: string; value: number; at?: number };

/** How far through a period a date falls, for `at`. */
export function periodPosition(date: string, start: string, end: string) {
  const day = (value: string) => Date.parse(`${value}T12:00:00Z`);
  const span = day(end) - day(start);
  return span > 0 ? Math.min(1, Math.max(0, (day(date) - day(start)) / span)) : 0.5;
}

/** Path through values placed evenly across width, scaled into [min, max]. */
function linePath(points: readonly PeriodPoint[], width: number, height: number, min: number, max: number, slots: number) {
  const span = max - min || 1;
  return points.map(({ value, at }, index) => {
    const x = at !== undefined ? at * width : slots > 1 ? (index / (slots - 1)) * width : width / 2;
    const y = height - ((value - min) / span) * height;
    return `${index ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
}

/**
 * The Hybrid's period chart, Swift Charts style: this period as a solid accent line, the one before as
 * a dashed tertiary line, a light grid, a dot on the last point, and a vertical rule while scrubbing.
 */
export function PeriodChart({ current, previous, height = 140, caption, empty = "Log a few more sessions to draw this period.", formatValue = (value) => value.toFixed(0) }: {
  current: PeriodPoint[];
  previous: PeriodPoint[];
  height?: number;
  caption: string;
  /** Said instead of a line when there are fewer than two points. */
  empty?: string;
  formatValue?: (value: number) => string;
}) {
  const { palette, styles } = useStyles();
  const [width, setWidth] = useState(300);
  const [scrub, setScrub] = useState<number | null>(null);
  const slots = Math.max(current.length, previous.length, 2);
  const all = [...current, ...previous].map((point) => point.value);
  if (current.length < 2) return <Text style={styles.empty}>{empty}</Text>;
  const rawMin = Math.min(...all), rawMax = Math.max(...all);
  const pad = (rawMax - rawMin) * 0.12 || 1;
  const min = rawMin - pad, max = rawMax + pad;
  const plotHeight = height - 8;
  // The first and last points sit in from the edges so the end dot is never cut off.
  const inset = 6;
  const plotWidth = Math.max(1, width - inset * 2);
  const x = (index: number) => inset + (current[index].at ?? index / (slots - 1)) * plotWidth;
  const y = (value: number) => 4 + plotHeight - ((value - min) / (max - min)) * plotHeight;
  const last = current.length - 1;
  const active = scrub ?? null;
  function pick(event: GestureResponderEvent) {
    const touch = event.nativeEvent.locationX;
    let nearest = 0;
    current.forEach((_, index) => { if (Math.abs(x(index) - touch) < Math.abs(x(nearest) - touch)) nearest = index; });
    setScrub(nearest);
  }
  const shown = active !== null ? current[active] : current[last];
  return (
    <View style={styles.wrap}>
      <Text style={styles.readout} accessibilityLiveRegion="polite">{`${shown.label.charAt(0).toUpperCase()}${shown.label.slice(1)} · ${formatValue(shown.value)}`}</Text>
      <View
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setScrub(null)}
        onResponderTerminate={() => setScrub(null)}
        accessible
        accessibilityLabel={`${caption} Latest ${formatValue(current[last].value)}${previous.length ? `, the period before ended at ${formatValue(previous[previous.length - 1].value)}` : ""}.`}
      >
        <Svg width={width} height={height}>
          {[0.25, 0.5, 0.75].map((fraction) => <Line key={fraction} x1={0} x2={width} y1={height * fraction} y2={height * fraction} stroke={palette.border} strokeWidth={0.5} />)}
          {previous.length > 1 ? <Path d={linePath(previous, plotWidth, plotHeight, min, max, slots)} transform={`translate(${inset} 4)`} stroke={palette.tertiary} strokeWidth={2} strokeDasharray="5 4" fill="none" /> : null}
          <Path d={linePath(current, plotWidth, plotHeight, min, max, slots)} transform={`translate(${inset} 4)`} stroke={palette.accent} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
          {active !== null ? <Line x1={x(active)} x2={x(active)} y1={0} y2={height} stroke={palette.muted} strokeWidth={1} /> : null}
          <Circle cx={x(active ?? last)} cy={y(current[active ?? last].value)} r={4.5} fill={palette.accent} stroke={palette.surface} strokeWidth={2} />
        </Svg>
      </View>
      <Text style={styles.caption}>{caption}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  wrap: { gap: spacing.xs, marginTop: spacing.xs },
  readout: { color: palette.muted, ...hybridType.footnote, fontVariant: ["tabular-nums"] },
  caption: { color: palette.muted, ...hybridType.footnote },
  empty: { color: palette.muted, ...hybridType.footnote }
}));
