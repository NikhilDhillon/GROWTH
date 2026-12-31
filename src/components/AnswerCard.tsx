import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";

/** A plain-sentence answer: an overline question, a 20 pt sentence, then an optional chart. */
export function AnswerCard({ question, answer, children }: { question: string; answer: string; children?: ReactNode }) {
  const { styles } = useStyles();
  return (
    <View style={styles.card}>
      <Text style={styles.question}>{question}</Text>
      <Text accessibilityRole="summary" style={styles.answer}>{answer}</Text>
      {children}
    </View>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg, gap: spacing.sm },
  question: { color: palette.muted, ...hybridType.overline },
  answer: { color: palette.ink, fontSize: 20, lineHeight: 26, fontWeight: "600" }
}));
