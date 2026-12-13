import "@/platform/polyfills";
import "react-native-gesture-handler";

import { Analytics } from "@vercel/analytics/react";
import { DefaultTheme, CommonActions, NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { BarChart3, Dumbbell, Home, ListChecks, Plus, Settings, Users } from "lucide-react-native";
import type { ComponentType, ReactNode } from "react";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { LogoMark } from "@/components/LogoMark";
import { BottomSheet } from "@/components/BottomSheet";
import { createThemedStyles } from "@/utils/themedStyles";
import { iron, ironFont, ironMetrics, ironType, isIron } from "@/utils/ironTheme";
import { WorkoutStrip } from "@/components/WorkoutStrip";
import { spacing, type ThemePalette } from "@/utils/theme";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";
import { useFitnessStore } from "@/store/useFitnessStore";
import { HomeScreen } from "@/screens/Home/HomeScreen";
import { RecordScreen } from "@/screens/Record/RecordScreen";
import { WorkoutScreen } from "@/screens/Workout/WorkoutScreen";
import { ExerciseScreen } from "@/screens/Exercise/ExerciseScreen";
import { BodyweightScreen } from "@/screens/Bodyweight/BodyweightScreen";
import { BodyCheckInScreen } from "@/screens/BodyCheckIn/BodyCheckInScreen";
import { ProgressScreen } from "@/screens/Progress/ProgressScreen";
import { SettingsScreen } from "@/screens/Settings/SettingsScreen";
import { GuidedWorkoutSettingsScreen } from "@/screens/Settings/GuidedWorkoutSettingsScreen";
import { AuthScreen } from "@/screens/Auth/AuthScreen";
import { LogsScreen } from "@/screens/Logs/LogsScreen";
import { SocialScreen } from "@/screens/Social/SocialScreen";
import { FlowWorkoutScreen, GuidedWorkoutScreen } from "@/screens/Workout/GuidedWorkoutScreen";
import { WorkoutSummaryScreen } from "@/screens/Workout/WorkoutSummaryScreen";
import { appLinking, navigationSection, routesWithoutOtherWorkouts, routeTitles, workoutRoute, withoutReorder } from "@/navigation/appNavigation";
import { defaultFlowMode } from "@/constants/defaultFlowMode";
import { endWorkoutActivity } from "@/services/workouts/workoutActivity";
import type { AppRouteName, PrimaryRouteName, RootStackParamList } from "@/navigation/appNavigation";
import { keyboardScrollProps } from "@/utils/keyboard";

type CurrentRouteName = AppRouteName;
type NavIcon = ComponentType<{ color: string; size: number; strokeWidth?: number }>;
type Destination = { key: string; name: AppRouteName; label: string; Icon: NavIcon; params?: Record<string, unknown> };

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

const appRoutes: Array<{ name: AppRouteName; component: ComponentType }> = [
  { name: "Home", component: HomeScreen },
  { name: "Record", component: RecordScreen },
  { name: "Log", component: WorkoutScreen },
  { name: "Exercises", component: ExerciseScreen },
  { name: "Bodyweight", component: BodyweightScreen },
  { name: "Progress", component: ProgressScreen },
  { name: "Social", component: SocialScreen },
  { name: "Logs", component: LogsScreen },
  { name: "Settings", component: SettingsScreen }
];
const primaryRoutes: Array<Destination & { name: PrimaryRouteName }> = [
  { key: "Home", name: "Home", label: "Home", Icon: Home },
  { key: "Record", name: "Record", label: "Record", Icon: Plus },
  { key: "Progress", name: "Progress", label: "Progress", Icon: BarChart3 },
  { key: "Logs", name: "Logs", label: "History", Icon: ListChecks }
];
const moreRoutes: Destination[] = [
  { key: "Exercises", name: "Exercises", label: "Exercises", Icon: Dumbbell },
  { key: "Social", name: "Social", label: "Social", Icon: Users },
  { key: "Settings", name: "Settings", label: "Settings", Icon: Settings },
];
// The phone apps' tabs are TRAIN · LIFTS · LOG · CREW. Record's weigh-in lives on TRAIN and its quick
// log in the start sheet; the Record route itself stays for deep links. Web keeps the tabs above.
const ironTabs: Destination[] = [
  { key: "Home", name: "Home", label: "Train", Icon: Home },
  { key: "Progress", name: "Progress", label: "Lifts", Icon: BarChart3 },
  { key: "Logs", name: "Logs", label: "Log", Icon: ListChecks },
  { key: "Social", name: "Social", label: "Crew", Icon: Users }
];
const ironMoreRoutes: Destination[] = [
  { key: "Exercises", name: "Exercises", label: "Exercises", Icon: Dumbbell },
  { key: "Settings", name: "Settings", label: "Settings", Icon: Settings }
];
const tabRoutes = isIron ? ironTabs : primaryRoutes;
const menuRoutes = isIron ? ironMoreRoutes : moreRoutes;

/** Which phone tab a screen belongs to. */
function ironSection(route: AppRouteName): AppRouteName | null {
  if (["Home", "Record", "Log", "ActiveWorkout", "FlowWorkout", "BodyCheckIn"].includes(route)) return "Home";
  if (["Progress", "Bodyweight"].includes(route)) return "Progress";
  if (["Logs", "WorkoutSummary"].includes(route)) return "Logs";
  if (route === "Social") return "Social";
  return null;
}
const workoutScreens: AppRouteName[] = ["ActiveWorkout", "FlowWorkout", "WorkoutSummary"];

/**
 * iPhone tabs cross-fade quickly instead of sliding in. Each switch is a stack push, and iOS
 * ignores touches until a push finishes, so the slide swallowed the first scroll after a switch.
 * Not "none": with no transition the screen underneath kept receiving the touches.
 */
function ironTabOptions(route: AppRouteName) {
  return isIron && ironTabs.some((tab) => tab.name === route) ? { animation: "fade" as const, animationDuration: 150 } : undefined;
}

export default function App() {
  const { palette, styles, colorScheme } = useStyles();
  const { width } = useWindowDimensions();
  const hydrate = useFitnessStore((state) => state.hydrate);
  const loading = useFitnessStore((state) => state.loading);
  const currentUser = useFitnessStore((state) => state.currentUser);
  const hasActiveWorkout = useFitnessStore((state) => Boolean(state.activeWorkout));
  // iPhone: the Lock Screen's workout ends with the workout (finished, discarded or signed out).
  useEffect(() => {
    if (!loading && !hasActiveWorkout) endWorkoutActivity();
  }, [loading, hasActiveWorkout]);
  const dataError = useFitnessStore((state) => state.dataError);
  const dataLoading = useFitnessStore((state) => state.dataLoading);
  const operationNotice = useFitnessStore((state) => state.operationNotice);
  const acceptFriendInvite = useFitnessStore((state) => state.acceptFriendInvite);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => isRecoveryUrl());
  const [pendingInviteToken, setPendingInviteToken] = useState(() => getInviteToken());
  const [activeRouteName, setActiveRouteName] = useState<CurrentRouteName>("Home");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const isLaptopWeb = Platform.OS === "web" && width >= 768;
  // Flow mode is a focus mode: no header, sidebar or tab bar while it is open.
  const focused = activeRouteName === "FlowWorkout";

  function updateActiveRoute() {
    const routeName = navigationRef.getCurrentRoute()?.name;
    if (isAppRouteName(routeName) || routeName === "ActiveWorkout" || routeName === "FlowWorkout" || routeName === "GuidedWorkoutSettings" || routeName === "WorkoutSummary" || routeName === "BodyCheckIn") {
      setActiveRouteName(routeName);
    }
  }

  function navigateApp(destination: Destination) {
    setAccountMenuOpen(false);
    if (navigationRef.isReady() && (destination.name !== activeRouteName || destination.params)) {
      navigationRef.dispatch(CommonActions.navigate({ name: destination.name, params: destination.params }));
    }
  }

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.style.colorScheme = colorScheme;
    document.documentElement.style.backgroundColor = palette.background;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = palette.background;
  }, [colorScheme, palette]);

  // The app names the tab itself; NavigationContainer's documentTitle is off, or it would
  // retitle it after each screen and to "undefined" on the login page, which has none.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = isPasswordRecovery ? "Reset Password - GROWTH" : currentUser ? "GROWTH" : "Login - GROWTH";
  }, [currentUser, isPasswordRecovery]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const styleId = "growth-touch-responsiveness";
    if (document.getElementById(styleId)) return;

    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      html, body, #root {
        touch-action: manipulation;
        -webkit-text-size-adjust: 100%;
      }

      body {
        overscroll-behavior-y: none;
      }

      *, *::before, *::after {
        -webkit-tap-highlight-color: transparent;
      }

      [role="button"], button, input, textarea, select {
        touch-action: manipulation;
      }

      [role="button"], button {
        -webkit-touch-callout: none;
        user-select: none;
      }
    `;
    document.head.appendChild(style);
  }, []);

  useEffect(() => {
    if (!currentUser || !pendingInviteToken || isPasswordRecovery) return;
    void acceptFriendInvite(pendingInviteToken).finally(() => {
      setPendingInviteToken(null);
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("invite");
        window.history.replaceState(window.history.state, document.title, `${url.pathname}${url.search}${url.hash}`);
      }
    });
  }, [acceptFriendInvite, currentUser, isPasswordRecovery, pendingInviteToken]);

  if (loading) {
    return (
      <SafeAreaProvider>
        {isIron ? <LaunchSkeleton /> : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: palette.background }}>
            <ActivityIndicator color={palette.ink} />
          </View>
        )}
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      {Platform.OS === "web" ? <Analytics /> : null}
      <NavigationContainer theme={{ ...DefaultTheme, dark: colorScheme === "dark", colors: { ...DefaultTheme.colors, primary: palette.accent, background: palette.background, card: palette.surface, text: palette.ink, border: palette.border, notification: palette.danger } }} key={currentUser?.id ?? "guest"} ref={navigationRef} documentTitle={{ enabled: false }} linking={{ ...appLinking, enabled: Boolean(currentUser) && !isPasswordRecovery }} onReady={updateActiveRoute} onStateChange={updateActiveRoute}>
        <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
        {!isIron && (dataError || operationNotice) ? noticeBanner(palette, { dataError, operationNotice, dataLoading, hydrate }) : null}
        {isPasswordRecovery ? (
          <AuthScreen
            forcePasswordUpdate
            onPasswordUpdated={() => {
              setIsPasswordRecovery(false);
              if (Platform.OS === "web" && typeof window !== "undefined") {
                window.history.replaceState({}, document.title, window.location.origin);
              }
            }}
          />
        ) : currentUser ? (
          <View style={[styles.appShell, isLaptopWeb && !focused && styles.appShellWithSidebar]}>
            {isLaptopWeb && !focused ? <AppSidebar activeRouteName={activeRouteName} onNavigate={navigateApp} /> : null}
            <Stack.Navigator
              UNSTABLE_router={isIron ? withoutReorder : undefined}
              screenOptions={({ route }) => ({
                header: () =>
                  (
                    <AppHeader
                      currentRouteName={route.name}
                      currentUserName={displayName(currentUser.name, currentUser.email)}
                      onOpenMenu={() => setAccountMenuOpen(true)}
                    />
                  )
              })}
            >
              {appRoutes.map((route) => (
                <Stack.Screen key={route.name} name={route.name} component={route.component} getId={() => route.name} options={ironTabOptions(route.name)} />
              ))}
              <Stack.Screen name="GuidedWorkoutSettings" component={GuidedWorkoutSettingsScreen} getId={() => "GuidedWorkoutSettings"} />
              <Stack.Screen name="BodyCheckIn" component={BodyCheckInScreen} getId={() => "BodyCheckIn"} />
              <Stack.Screen name="ActiveWorkout" component={GuidedWorkoutScreen} getId={() => "ActiveWorkout"} />
              <Stack.Screen name="FlowWorkout" component={FlowWorkoutScreen} getId={() => "FlowWorkout"} options={{ headerShown: false, animation: "fade" }} />
              <Stack.Screen name="WorkoutSummary" component={WorkoutSummaryScreen} getId={({ params }) => params?.workoutId} />
            </Stack.Navigator>
            {isIron && !focused && !workoutScreens.includes(activeRouteName) ? <WorkoutStrip onOpen={() => {
              const workout = useFitnessStore.getState();
              const to = workoutRoute(workout.guidedWorkoutPreferences?.flowMode ?? defaultFlowMode);
              if (navigationRef.isReady()) navigationRef.dispatch((state) => {
                const routes = routesWithoutOtherWorkouts(state.routes, to, `${to}-${Date.now().toString(36)}`);
                return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
              });
            }} /> : null}
            {!isLaptopWeb && !focused ? <MobileNavigation activeRouteName={activeRouteName} onNavigate={navigateApp} /> : null}
            {currentUser ? <AccountMenu visible={accountMenuOpen} name={displayName(currentUser.name, currentUser.email)} email={currentUser.email} onClose={() => setAccountMenuOpen(false)} onNavigate={navigateApp} /> : null}
          </View>
        ) : (
          <AuthScreen />
        )}
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

function isRecoveryUrl() {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  const value = `${window.location.search}&${window.location.hash}`;
  return value.includes("type=recovery");
}

function getInviteToken() {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("invite");
}

function displayName(name: string, email: string) {
  return name.trim() || email.split("@")[0] || "User";
}

function isAppRouteName(value: unknown): value is AppRouteName {
  return typeof value === "string" && value in routeTitles;
}

/** Data errors and one-off notices: under the header on phones, above the app on web. */
function noticeBanner(palette: ThemePalette, notice: { dataError: string | null; operationNotice: string | null; dataLoading: boolean; hydrate: () => unknown }) {
  const { dataError, operationNotice, dataLoading, hydrate } = notice;
  return (
    <View style={{ backgroundColor: palette.surface, borderBottomWidth: 1, borderColor: palette.border, padding: spacing.md, gap: spacing.sm }}>
      <Text accessibilityRole="alert" style={{ color: palette.ink, ...iron(ironType.detail) }}>
        {dataError ? `Could not refresh data. Your saved records are preserved. ${dataError}` : operationNotice}
      </Text>
      {dataError ? (
        <Pressable accessibilityRole="button" disabled={dataLoading} onPress={() => void hydrate()} style={pressableFeedback({ paddingVertical: spacing.sm })}>
          <Text style={{ color: palette.ink, fontWeight: "700" }}>{dataLoading ? "Retrying…" : "Retry loading"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function AppHeader({ currentRouteName, currentUserName, onOpenMenu }: {
  currentRouteName: CurrentRouteName;
  currentUserName: string;
  onOpenMenu: () => void;
}) {
  const { palette, styles } = useStyles();
  const dataError = useFitnessStore((state) => state.dataError);
  const operationNotice = useFitnessStore((state) => state.operationNotice);
  const dataLoading = useFitnessStore((state) => state.dataLoading);
  const hydrate = useFitnessStore((state) => state.hydrate);
  return (
    <SafeAreaView style={styles.headerSafe} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} numberOfLines={1}>{isIron ? ironTitles[currentRouteName] ?? routeTitles[currentRouteName] : routeTitles[currentRouteName]}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Account menu for ${currentUserName}`} hitSlop={touchHitSlop} onPress={onOpenMenu} style={pressableFeedback(styles.accountButton)}>
          <Avatar name={currentUserName} />
        </Pressable>
      </View>
      {isIron && (dataError || operationNotice) ? noticeBanner(palette, { dataError, operationNotice, dataLoading, hydrate }) : null}
    </SafeAreaView>
  );
}

function MobileNavigation({ activeRouteName, onNavigate }: {
  activeRouteName: CurrentRouteName;
  onNavigate: (destination: Destination) => void;
}) {
  const { palette, styles } = useStyles();
  const section = isIron ? ironSection(activeRouteName) : navigationSection(activeRouteName);
  return <SafeAreaView style={styles.bottomSafe} edges={["bottom", "left", "right"]}>
    <View style={styles.bottomBar}>
      {tabRoutes.map((route) => {
        const selected = section === route.name;
        const Icon = route.Icon;
        const tint = selected ? isIron ? palette.accent : palette.ink : palette.muted;
        return <Pressable key={route.key} accessibilityRole="button" accessibilityLabel={route.label} accessibilityState={{ selected }} onPress={() => onNavigate(route)} style={pressableFeedback([styles.bottomItem, selected && styles.bottomItemActive])}>{isIron ? <Icon size={22} color={tint} strokeWidth={2.2} /> : <Icon size={22} color={tint} />}<Text style={[styles.bottomLabel, selected && styles.menuItemTextActive, selected && isIron && { color: palette.accent }]}>{route.label}</Text></Pressable>;
      })}
    </View>
  </SafeAreaView>;
}

function DestinationButton({ destination, selected = false, onNavigate }: { destination: Destination; selected?: boolean; onNavigate: (destination: Destination) => void }) {
  const { palette, styles } = useStyles();
  const Icon = destination.Icon;
  return <Pressable accessibilityRole="button" accessibilityLabel={destination.label} accessibilityState={{ selected }} onPress={() => onNavigate(destination)} style={pressableFeedback([styles.menuItem, selected && styles.menuItemActive])}><Icon size={20} color={selected ? palette.ink : palette.muted} /><Text numberOfLines={1} style={[styles.menuItemText, selected && styles.menuItemTextActive]}>{destination.label}</Text></Pressable>;
}

function AccountMenu({ visible, name, email, onClose, onNavigate }: { visible: boolean; name: string; email: string; onClose: () => void; onNavigate: (destination: Destination) => void }) {
  const { styles } = useStyles();
  const insets = useSafeAreaInsets();
  return <Modal animationType="none" transparent statusBarTranslucent visible={visible} onRequestClose={onClose}>
    <Pressable accessibilityRole="button" accessibilityLabel="Close account menu" onPress={onClose} style={styles.accountBackdrop} />
    <View accessibilityViewIsModal style={[styles.accountMenu, { top: insets.top + 58 }]}>
      <View style={styles.accountWho}>
        <Text numberOfLines={1} style={styles.accountName}>{name}</Text>
        {email && email !== name ? <Text numberOfLines={1} style={styles.accountEmail}>{email}</Text> : null}
      </View>
      {menuRoutes.map((destination) => <DestinationButton key={destination.key} destination={destination} onNavigate={onNavigate} />)}
    </View>
  </Modal>;
}

/** The phone apps name their tabs differently; other screens keep their titles. */
const ironTitles: Partial<Record<AppRouteName, string>> = { Home: "Train", Progress: "Lifts", Logs: "Log", Social: "Crew", Record: "Weigh in" };

/** Iron never shows a centred spinner: grey bars where the first screen will draw. */
function LaunchSkeleton() {
  const { styles } = useStyles();
  return <SafeAreaView style={styles.skeleton} edges={["top", "left", "right", "bottom"]} accessibilityLabel="Loading your training" accessibilityRole="progressbar">
    <View style={[styles.skeletonBar, { width: "40%", height: 14 }]} />
    <View style={[styles.skeletonBar, { width: "70%", height: 40 }]} />
    <View style={[styles.skeletonBar, { height: 76 }]} />
    <View style={[styles.skeletonBar, { height: 60 }]} />
    <View style={styles.skeletonGrid}>{[0, 1, 2, 3].map((index) => <View key={index} style={[styles.skeletonBar, styles.skeletonTile]} />)}</View>
  </SafeAreaView>;
}

function AppSidebar({ activeRouteName, onNavigate }: { activeRouteName: CurrentRouteName; onNavigate: (destination: Destination) => void }) {
  const { palette, styles } = useStyles();
  const section = navigationSection(activeRouteName);
  return <SafeAreaView style={styles.sidebarSafe} edges={["top", "left", "bottom"]}>
    <View style={styles.sidebar}>
      <View style={styles.sidebarHeader}><LogoMark size={32} /><Text style={styles.sidebarBrand}>GROWTH</Text></View>
      <ScrollView contentContainerStyle={styles.sidebarList} {...keyboardScrollProps} showsVerticalScrollIndicator={false}>
        {primaryRoutes.map((destination) => <DestinationButton key={destination.key} destination={destination} selected={section === destination.name} onNavigate={onNavigate} />)}
        <Text style={styles.sidebarGroup}>More</Text>
        {moreRoutes.map((destination) => <DestinationButton key={destination.key} destination={destination} selected={destination.name === activeRouteName && !destination.params} onNavigate={onNavigate} />)}
      </ScrollView>
    </View>
  </SafeAreaView>;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  appShell: {
    flex: 1
  },
  appShellWithSidebar: {
    paddingLeft: 248
  },
  bottomSafe: { backgroundColor: palette.surface, borderTopWidth: 1, borderColor: palette.border, ...iron({ backgroundColor: palette.background }) },
  bottomBar: { flexDirection: "row", paddingHorizontal: spacing.xs, paddingVertical: spacing.xs, gap: 2, ...iron({ paddingVertical: 0 }) },
  skeleton: { flex: 1, backgroundColor: palette.background, paddingHorizontal: ironMetrics.margin, paddingTop: spacing.xxl, gap: spacing.lg },
  skeletonBar: { height: 20, borderRadius: 4, backgroundColor: palette.surfaceAlt },
  skeletonGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  skeletonTile: { width: "47%", height: 96 },
  accountButton: { borderRadius: 999 },
  accountBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: palette.overlay },
  accountMenu: { position: "absolute", right: spacing.md, width: 232, maxWidth: "90%", paddingBottom: spacing.xs, borderRadius: isIron ? ironMetrics.radius : 16, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, overflow: "hidden" },
  accountWho: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: palette.border, marginBottom: spacing.xs, gap: 2 },
  accountName: { color: palette.ink, fontSize: 15, fontWeight: "700" },
  accountEmail: { color: palette.muted, fontSize: 12 },
  bottomItem: { flex: 1, minWidth: 44, minHeight: 56, borderRadius: 8, alignItems: "center", justifyContent: "center", gap: 4, ...iron({ borderRadius: 0 }) },
  bottomItemActive: { backgroundColor: palette.accentSoft, ...iron({ backgroundColor: "transparent" }) },
  bottomLabel: { color: palette.muted, fontSize: 11, fontWeight: "800", ...iron({ ...ironType.label }) },
  sidebarGroup: { color: palette.muted, fontSize: 12, fontWeight: "800", padding: spacing.md },
  headerSafe: {
    backgroundColor: palette.surface,
    borderBottomColor: palette.border,
    borderBottomWidth: 1,
    ...iron({ backgroundColor: palette.background })
  },
  header: {
    minHeight: 58,
    maxWidth: 880,
    width: "100%",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...iron({ minHeight: 52, paddingHorizontal: ironMetrics.margin })
  },
  sidebarSafe: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 248,
    zIndex: 10,
    backgroundColor: palette.surface,
    borderRightColor: palette.border,
    borderRightWidth: 1
  },
  sidebar: {
    flex: 1,
    padding: spacing.md,
    gap: spacing.md
  },
  sidebarHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomColor: palette.border,
    borderBottomWidth: 1
  },
  sidebarBrand: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 2
  },
  sidebarList: {
    gap: spacing.xs
  },
  headerTitle: {
    flex: 1,
    color: palette.ink,
    fontSize: 19,
    fontWeight: "900",
    ...iron({ ...ironFont.heavy, fontSize: 20, letterSpacing: 2, textTransform: "uppercase" as const })
  },
  menuItem: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: 8,
    paddingHorizontal: spacing.md,
    borderColor: "transparent",
    borderWidth: 1
  },
  menuItemActive: {
    backgroundColor: palette.accentSoft,
    borderColor: palette.border
  },
  menuItemText: {
    color: palette.muted,
    fontSize: 16,
    fontWeight: "800"
  },
  menuItemTextActive: {
    color: palette.ink
  }
}));
