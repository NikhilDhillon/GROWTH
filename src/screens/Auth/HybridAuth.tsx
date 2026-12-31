import { Eye, EyeOff } from "lucide-react-native";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/Button";
import { GroupedList, ListRow } from "@/components/GroupedList";
import { PlateGlyph } from "@/components/PlateGlyph";
import { Screen } from "@/components/Screen";
import { SegmentedControl } from "@/components/SegmentedControl";
import { plainAuthError } from "@/screens/Auth/authMessages";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { pressableFeedback } from "@/utils/touch";

export type AuthMode = "login" | "register" | "reset" | "update";

/** Signing in on phones: two fields and one button, with the password there to check instead of typing it twice. */
export function HybridAuth({ mode, name, email, password, busy, error, notice, demoAvailable, onMode, onName, onEmail, onPassword, onSubmit, onDemo }: {
  mode: AuthMode; name: string; email: string; password: string; busy: boolean; error: string | null; notice: string | null; demoAvailable: boolean;
  onMode: (mode: AuthMode) => void; onName: (value: string) => void; onEmail: (value: string) => void; onPassword: (value: string) => void; onSubmit: () => void; onDemo: () => void;
}) {
  const { palette, styles } = useStyles();
  const [visible, setVisible] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const creating = mode === "register";
  const copy = {
    login: { title: "Welcome", detail: "Your workouts are saved to your account.", action: "Log in" },
    register: { title: "Create your account", detail: "So your workouts are safe if you change phones.", action: "Create account" },
    reset: { title: "Reset your password", detail: "We'll email you a link to choose a new one.", action: "Send the link" },
    update: { title: "Choose a new password", detail: "You'll stay signed in on this phone.", action: "Save password" }
  }[mode];
  const missing = (mode !== "update" && !email.trim()) || (mode !== "reset" && !password) || (creating && !name.trim());
  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <Screen scroll>
        <View style={styles.brand}>
          <PlateGlyph size={26} />
          <Text style={styles.brandName}>GROWTH</Text>
        </View>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>{copy.title}</Text>
          <Text style={styles.detail}>{copy.detail}</Text>
        </View>
        {mode === "login" || creating ? <SegmentedControl accessibilityLabel="Log in or create an account" value={mode} onChange={onMode} options={[{ key: "login", label: "Log in" }, { key: "register", label: "Create account" }]} /> : null}
        <View style={styles.fields}>
          {creating ? <Field label="Name" value={name} onChangeText={onName} editable={!busy} autoComplete="name" textContentType="name" autoCapitalize="words" returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()} submitBehavior="submit" /> : null}
          {mode !== "update" ? <Field inputRef={emailRef} label="Email" value={email} onChangeText={onEmail} editable={!busy} autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" keyboardType="email-address"
            returnKeyType={mode === "reset" ? "go" : "next"} submitBehavior={mode === "reset" ? "blurAndSubmit" : "submit"} onSubmitEditing={() => mode === "reset" ? onSubmit() : passwordRef.current?.focus()} /> : null}
          {mode !== "reset" ? <Field inputRef={passwordRef} label={mode === "update" ? "New password" : "Password"} value={password} onChangeText={onPassword} editable={!busy} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false}
            autoComplete={mode === "login" ? "current-password" : "new-password"} textContentType={mode === "login" ? "password" : "newPassword"} returnKeyType="go" onSubmitEditing={onSubmit}
            trailing={<Pressable accessibilityRole="button" accessibilityLabel={visible ? "Hide password" : "Show password"} onPress={() => setVisible(!visible)} style={pressableFeedback(styles.eye)}>
              {visible ? <EyeOff size={20} color={palette.muted} /> : <Eye size={20} color={palette.muted} />}
            </Pressable>} /> : null}
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{plainAuthError(error)}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
        <Button label={copy.action} variant="primary" size="lg" fullWidth loading={busy} disabled={missing} onPress={onSubmit} />
        {mode === "login" ? <Button label="Forgot your password?" variant="ghost" fullWidth disabled={busy} onPress={() => onMode("reset")} /> : null}
        {mode === "reset" ? <Button label="Back to log in" variant="ghost" fullWidth disabled={busy} onPress={() => onMode("login")} /> : null}
        {demoAvailable && mode !== "update" ? <GroupedList><ListRow title="Try the demo account" subtitle="18 weeks of sample training, on this phone only. Development builds." disabled={busy} onPress={onDemo} /></GroupedList> : null}
      </Screen>
    </SafeAreaView>
  );
}

function Field({ label, trailing, inputRef, ...props }: TextInputProps & { label: string; trailing?: ReactNode; inputRef?: RefObject<TextInput | null> }) {
  const { palette, styles } = useStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.box}>
        <TextInput ref={inputRef} accessibilityLabel={label} placeholderTextColor={palette.muted} {...props} style={styles.input} />
        {trailing}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.background },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingTop: spacing.xl },
  brandName: { color: palette.ink, fontSize: 17, fontWeight: "800", letterSpacing: 2 },
  heading: { gap: spacing.xs, paddingVertical: spacing.sm },
  title: { color: palette.ink, ...hybridType.largeTitle },
  detail: { color: palette.muted, ...hybridType.body },
  fields: { gap: spacing.lg },
  field: { gap: 6 },
  label: { color: palette.muted, ...hybridType.callout },
  box: { minHeight: 52, flexDirection: "row", alignItems: "center", borderRadius: hybridMetrics.radius, backgroundColor: palette.surface },
  input: { flex: 1, minWidth: 0, minHeight: 52, paddingHorizontal: spacing.lg, color: palette.ink, fontSize: 17 },
  eye: { width: 52, minHeight: 52, alignItems: "center", justifyContent: "center" },
  error: { color: palette.danger, ...hybridType.callout },
  notice: { color: palette.ink, ...hybridType.callout }
}));
