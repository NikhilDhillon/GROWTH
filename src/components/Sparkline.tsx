import Svg, { Path } from "react-native-svg";

import { sparkPath } from "@/screens/Home/ironHomeData";
import { useThemePalette } from "@/utils/themedStyles";

/** A small accent trend line for a grouped-list row. */
export function Sparkline({ values, width = 56, height = 22 }: { values: readonly number[]; width?: number; height?: number }) {
  const palette = useThemePalette();
  const path = sparkPath(values, width, height - 4);
  if (!path) return null;
  return (
    <Svg width={width} height={height} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={path} transform="translate(0 2)" stroke={palette.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
