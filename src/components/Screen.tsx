import { ReactNode } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { createThemedStyles } from "@/utils/themedStyles";
import { iron, hybridMetrics } from "@/utils/ironTheme";
import { spacing } from "@/utils/theme";
import { keyboardScrollProps } from "@/utils/keyboard";

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const { palette, styles } = useStyles();
  const content = <View style={styles.inner}>{children}</View>;

  return (
    <SafeAreaView style={styles.safe} edges={["left", "right"]}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          {...keyboardScrollProps}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
        >
          {content}
        </ScrollView>
      ) : content}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: palette.background
  },
  scroll: {
    paddingBottom: spacing.xxl,
    // Phones: room under the last card for the floating tab bar and the workout accessory.
    ...iron({ paddingBottom: 168 }),
    ...(Platform.OS === "web" ? { touchAction: "pan-y pinch-zoom" } : null)
  },
  inner: {
    width: "100%",
    maxWidth: 880,
    alignSelf: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.lg,
    ...iron({ paddingHorizontal: hybridMetrics.margin })
  }
}));
