import { ReactNode, useEffect, useRef } from "react";
import { Animated, Easing, Keyboard, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";

import { bottomSheetLayout } from "@/components/bottomSheetLayout";
import { useKeyboardHeight } from "@/utils/keyboard";
import { createThemedStyles } from "@/utils/themedStyles";
import { iron, hybridMetrics, hybridType, isIron } from "@/utils/ironTheme";
import { spacing } from "@/utils/theme";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";

/**
 * Render inside a transparent Modal. The backdrop dims while the opaque sheet
 * slides up from the bottom edge; tapping anywhere outside the sheet closes it.
 *
 * While the keyboard is up the sheet rests on top of it, capped so the header stays on
 * screen (see bottomSheetLayout), and the first tap outside the sheet, or on its header,
 * only hides the keyboard. Lists inside should scroll with flexShrink: 1 and
 * keyboardDismissProps rather than a fixed height.
 */
export function BottomSheet({ title, eyebrow, closeLabel, onClose, disabled = false, children }: {
  title: string;
  eyebrow?: string;
  closeLabel?: string;
  onClose: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const { palette, styles } = useStyles();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const layout = bottomSheetLayout({ windowHeight, topInset: insets.top, bottomInset: insets.bottom, keyboardHeight });
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // Driven from JS on purpose. With the native driver the JS copy of the value stays at 0
    // while the sheet slides; an autofocused field opens the keyboard mid-slide, the sheet
    // re-renders (its maxHeight and padding change) and commits that stale 0, which drops
    // the sheet below the screen with only its title showing. A 260 ms slide costs nothing
    // on the JS thread.
    Animated.timing(progress, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [progress]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [480, 0] });
  const label = closeLabel ?? `Close ${title}`;
  const dismissKeyboard = () => Keyboard.dismiss();
  const pressBackdrop = () => layout.keyboardOpen ? dismissKeyboard() : onClose();
  return (
    <View style={[styles.layer, { paddingBottom: layout.lift }]}>
      <Animated.View style={[styles.backdrop, { opacity: progress }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={layout.keyboardOpen ? "Hide keyboard" : label} disabled={disabled && !layout.keyboardOpen} style={StyleSheet.absoluteFill} onPress={pressBackdrop} />
      </Animated.View>
      <Animated.View accessibilityViewIsModal style={[styles.sheet, { maxHeight: layout.maxHeight, paddingBottom: layout.paddingBottom, transform: [{ translateY }] }]}>
        <Pressable accessible={false} onPress={dismissKeyboard}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
              <Text accessibilityRole={isIron ? "header" : undefined} style={styles.title}>{title}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} hitSlop={touchHitSlop} onPress={onClose} style={pressableFeedback(styles.close)}>
              <X size={20} color={palette.ink} />
            </Pressable>
          </View>
        </Pressable>
        <View style={styles.content}>{children}</View>
      </Animated.View>
    </View>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  layer: {
    flex: 1,
    justifyContent: "flex-end"
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: palette.overlay
  },
  sheet: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: palette.border,
    paddingTop: spacing.sm,
    // Hybrid: the page colour, so grouped cards inside read as cards.
    ...iron({ borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0, backgroundColor: palette.background })
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: palette.border,
    marginBottom: spacing.xs
  },
  header: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    ...iron({ paddingHorizontal: hybridMetrics.margin, paddingBottom: spacing.sm })
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  eyebrow: {
    color: palette.muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.1,
    textTransform: "uppercase",
    ...iron({ ...hybridType.label, letterSpacing: 0 })
  },
  title: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "800",
    ...iron({ ...hybridType.title2 })
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 999,
    ...iron({ width: 36, height: 36, borderRadius: 18 }),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.surfaceAlt
  },
  content: {
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    gap: 2,
    flexShrink: 1,
    // Iron: sheet rows line up with the sheet title.
    ...iron({ paddingHorizontal: hybridMetrics.margin })
  }
}));
