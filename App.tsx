import "@/platform/polyfills";
import "react-native-gesture-handler";

import { Analytics } from "@vercel/analytics/react";
import { DefaultTheme, CommonActions, NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { BarChart3, CalendarDays, ChevronLeft, Dumbbell, Home, House, ListChecks, Plus, Settings, TrendingUp, Users, X } from "lucide-react-native";
import type { ComponentType, ReactNode } from "react";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { applyColorScheme, storedColorScheme } from "@/utils/colorScheme";
import { LogoMark } from "@/components/LogoMark";
import { BottomSheet } from "@/components/BottomSheet";
import { createThemedStyles } from "@/utils/themedStyles";
import { showExactWeights } from "@/utils/units";
import { iron, hybridMetrics, hybridType, isIron } from "@/utils/ironTheme";
import { WorkoutStrip } from "@/components/WorkoutStrip";
import { spacing, type ThemePalette } from "@/utils/theme";
import { pressableFeedback, touchHitSlop } from "@/utils/touch";
import { useFitnessStore } from "@/store/useFitnessStore";
import { useNutritionStore } from "@/store/useNutritionStore";
import { useMachinePhotoStore } from "@/store/useMachinePhotoStore";
import { HomeScreen } from "@/screens/Home/HomeScreen";
import { RecordScreen } from "@/screens/Record/RecordScreen";
import { WorkoutScreen } from "@/screens/Workout/WorkoutScreen";
import { ExerciseScreen } from "@/screens/Exercise/ExerciseScreen";
import { BodyweightScreen } from "@/screens/Bodyweight/BodyweightScreen";
import { BodyCheckInScreen } from "@/screens/BodyCheckIn/BodyCheckInScreen";
import { NutritionScreen } from "@/screens/Nutrition/NutritionScreen";
import { ProgressDetailScreen, ProgressScreen } from "@/screens/Progress/ProgressScreen";
import { RecordsScreen } from "@/screens/Progress/RecordsScreen";
import { SettingsScreen } from "@/screens/Settings/SettingsScreen";
import { SettingsDetailScreen } from "@/screens/Settings/HybridSettings";
import { GuidedWorkoutSettingsScreen } from "@/screens/Settings/GuidedWorkoutSettingsScreen";
import { AuthScreen } from "@/screens/Auth/AuthScreen";
import { LogsScreen } from "@/screens/Logs/LogsScreen";
import { SocialScreen } from "@/screens/Social/SocialScreen";
import { FlowWorkoutScreen, GuidedWorkoutScreen } from "@/screens/Workout/GuidedWorkoutScreen";
import { WorkoutSummaryScreen } from "@/screens/Workout/WorkoutSummaryScreen";
import { phoneTitle } from "@/navigation/phoneTitles";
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
// Nutrition data follows the signed-in account synchronously, before any screen renders for it,
// so a late response for the previous account is discarded and logout clears it.
useNutritionStore.getState().bindAccount(useFitnessStore.getState().currentUser?.id);
useMachinePhotoStore.getState().bindAccount(useFitnessStore.getState().currentUser?.id);
// Phones: a Light or Dark choice from Settings overrides the system appearance from launch.
if (isIron) applyColorScheme(storedColorScheme());
if (isIron) showExactWeights();
useFitnessStore.subscribe((state) => {
  useNutritionStore.getState().bindAccount(state.currentUser?.id);
  // Logging out or switching accounts drops cached photo URLs and the photo list.
  useMachinePhotoStore.getState().bindAccount(state.currentUser?.id);
});

const appRoutes: Array<{ name: AppRouteName; component: ComponentType }> = [
  { name: "Home", component: HomeScreen },
  { name: "Record", component: RecordScreen },
  { name: "Log", component: WorkoutScreen },
  { name: "Exercises", component: ExerciseScreen },
  { name: "Bodyweight", component: BodyweightScreen },
  { name: "Nutrition", component: NutritionScreen },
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
// The phone apps' tabs are Today · History · Progress · Friends. Profile sits behind the avatar at the
// top right, so phones have no More menu. Record's weigh-in lives on Today (Body check-in) and its
// quick log in the Start sheet; the Record route itself stays for web and deep links. Web keeps the tabs above.
const ironTabs: Destination[] = [
  { key: "Home", name: "Home", label: "Today", Icon: House },
  { key: "Logs", name: "Logs", label: "History", Icon: CalendarDays },
  { key: "Progress", name: "Progress", label: "Progress", Icon: TrendingUp },
  { key: "Social", name: "Social", label: "Friends", Icon: Users }
];
const tabRoutes = isIron ? ironTabs : primaryRoutes;
const profileDestination: Destination = { key: "Settings", name: "Settings", label: "Profile", Icon: Settings };

/** Which phone tab a screen belongs to. Profile (Settings) belongs to none. */
export function ironSection(route: AppRouteName): AppRouteName | null {
  if (["Home", "Record", "Log", "ActiveWorkout", "FlowWorkout", "BodyCheckIn", "Nutrition"].includes(route)) return "Home";
  if (["Progress", "ProgressDetail", "Records", "Bodyweight", "Exercises"].includes(route)) return "Progress";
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
                      params={route.params}
                      currentUserName={displayName(currentUser.name, currentUser.email)}
                      onOpenMenu={() => isIron ? navigateApp(profileDestination) : setAccountMenuOpen(true)}
                      onBack={() => navigationRef.isReady() && navigationRef.canGoBack() ? navigationRef.goBack() : navigateApp(ironTabs[0])}
                    />
                  )
              })}
            >
              {appRoutes.map((route) => (
                <Stack.Screen key={route.name} name={route.name} component={route.component} getId={() => route.name} options={ironTabOptions(route.name)} />
              ))}
              <Stack.Screen name="GuidedWorkoutSettings" component={GuidedWorkoutSettingsScreen} getId={() => "GuidedWorkoutSettings"} />
              {isIron ? <Stack.Screen name="SettingsDetail" component={SettingsDetailScreen} getId={({ params }) => params?.section ?? "SettingsDetail"} /> : null}
              <Stack.Screen name="BodyCheckIn" component={BodyCheckInScreen} getId={() => "BodyCheckIn"} />
              <Stack.Screen name="ProgressDetail" component={ProgressDetailScreen} getId={({ params }) => `${params?.tab ?? "strength"}-${params?.exerciseId ?? ""}`} />
              <Stack.Screen name="Records" component={RecordsScreen} getId={() => "Records"} />
              <Stack.Screen name="ActiveWorkout" component={GuidedWorkoutScreen} getId={() => "ActiveWorkout"} />
              <Stack.Screen name="FlowWorkout" component={FlowWorkoutScreen} getId={() => "FlowWorkout"} options={{ headerShown: false, animation: isIron ? "slide_from_bottom" : "fade", gestureDirection: "vertical" }} />
              <Stack.Screen name="WorkoutSummary" component={WorkoutSummaryScreen} getId={({ params }) => params?.workoutId}
                // Phones: Finish presents the completion sheet; from History it is a pushed page.
                options={({ route }) => isIron && route.params?.complete ? { presentation: "modal", headerShown: false, gestureEnabled: false } : {}} />
            </Stack.Navigator>
{!isLaptopWeb && !focused ? <MobileNavigation activeRouteName={activeRouteName} onNavigate={navigateApp} accessory={isIron && !workoutScreens.includes(activeRouteName) ? <WorkoutStrip onOpen={() => {
              const workout = useFitnessStore.getState();
              const to = workoutRoute(workout.guidedWorkoutPreferences?.flowMode ?? defaultFlowMode, isIron);
              if (navigationRef.isReady()) navigationRef.dispatch((state) => {
                const routes = routesWithoutOtherWorkouts(state.routes, to, `${to}-${Date.now().toString(36)}`);
                return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
              });
            }} /> : null} /> : null}
            {currentUser && !isIron ? <AccountMenu visible={accountMenuOpen} name={displayName(currentUser.name, currentUser.email)} email={currentUser.email} onClose={() => setAccountMenuOpen(false)} onNavigate={navigateApp} /> : null}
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

/** Data errors and one-off notices above the app on web and in Classic. */
function noticeBanner(palette: ThemePalette, notice: { dataError: string | null; operationNotice: string | null; dataLoading: boolean; hydrate: () => unknown }) {
  const { dataError, operationNotice, dataLoading, hydrate } = notice;
  return (
    <View style={{ backgroundColor: palette.surface, borderBottomWidth: 1, borderColor: palette.border, padding: spacing.md, gap: spacing.sm }}>
      <Text accessibilityRole="alert" style={{ color: palette.ink, ...iron(hybridType.footnote) }}>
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

/**
 * The phones' version of the banner: a card you can put away. A failed refresh stays until it
 * works; a one-off notice goes when it is dismissed.
 */
function NoticeCard({ dataError, operationNotice, dataLoading, hydrate }: { dataError: string | null; operationNotice: string | null; dataLoading: boolean; hydrate: () => unknown }) {
  const { palette, styles } = useStyles();
  return (
    <View style={styles.notice}>
      <View style={styles.noticeCopy}>
        <Text accessibilityRole="alert" style={styles.noticeText}>
          {dataError ? "Couldn't refresh. Everything you saved on this phone is still here." : operationNotice}
        </Text>
        {dataError ? <Text style={styles.noticeDetail}>{dataError}</Text> : null}
        {dataError ? (
          <Pressable accessibilityRole="button" disabled={dataLoading} hitSlop={touchHitSlop} onPress={() => void hydrate()} style={pressableFeedback(styles.noticeAction)}>
            <Text style={styles.noticeActionText}>{dataLoading ? "Trying again…" : "Try again"}</Text>
          </Pressable>
        ) : null}
      </View>
      {!dataError ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={() => useFitnessStore.setState({ operationNotice: null })} style={pressableFeedback(styles.noticeClose)}>
          <X size={18} color={palette.muted} strokeWidth={2.4} />
        </Pressable>
      ) : null}
    </View>
  );
}

function AppHeader({ currentRouteName, params, currentUserName, onOpenMenu, onBack }: {
  currentRouteName: CurrentRouteName;
  params?: object;
  currentUserName: string;
  onOpenMenu: () => void;
  onBack: () => void;
}) {
  const { palette, styles } = useStyles();
  const dataError = useFitnessStore((state) => state.dataError);
  const operationNotice = useFitnessStore((state) => state.operationNotice);
  const dataLoading = useFitnessStore((state) => state.dataLoading);
  const hydrate = useFitnessStore((state) => state.hydrate);
  const exercises = useFitnessStore((state) => isIron ? state.exercises : null);
  if (isIron) {
    // Tabs get a native large title with the avatar (Profile) at the right; Today also carries the
    // date above it. Every other page is pushed: a back chevron and a centred title.
    const tabRoot = ironTabs.some((tab) => tab.name === currentRouteName);
    const title = phoneTitle(currentRouteName, params, (id) => exercises?.find((exercise) => exercise.id === id)?.name);
    return (
      <SafeAreaView style={styles.headerSafe} edges={["top", "left", "right"]}>
        {tabRoot ? (
          <View style={styles.largeHeader}>
            <View style={styles.largeHeaderText}>
              {currentRouteName === "Home" ? <Text style={styles.headerOverline}>{new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }).toUpperCase()}</Text> : null}
              <Text accessibilityRole="header" style={styles.largeTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{title}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Profile, ${currentUserName}`} hitSlop={touchHitSlop} onPress={onOpenMenu} style={pressableFeedback(styles.accountButton)}>
              <Avatar name={currentUserName} size={36} />
            </Pressable>
          </View>
        ) : (
          <View style={styles.pushedHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={touchHitSlop} onPress={onBack} style={pressableFeedback(styles.backButton)}>
              <ChevronLeft size={26} color={palette.accent} strokeWidth={2.4} />
            </Pressable>
            <Text accessibilityRole="header" style={styles.pushedTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{title}</Text>
            <View style={styles.backButton} />
          </View>
        )}
        {dataError || operationNotice ? <NoticeCard dataError={dataError} operationNotice={operationNotice} dataLoading={dataLoading} hydrate={hydrate} /> : null}
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.headerSafe} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} numberOfLines={1}>{routeTitles[currentRouteName]}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Account menu for ${currentUserName}`} hitSlop={touchHitSlop} onPress={onOpenMenu} style={pressableFeedback(styles.accountButton)}>
          <Avatar name={currentUserName} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function MobileNavigation({ activeRouteName, onNavigate, accessory }: {
  activeRouteName: CurrentRouteName;
  onNavigate: (destination: Destination) => void;
  /** Phones: the running workout's accessory, riding above the tab bar. */
  accessory?: ReactNode;
}) {
  const { palette, styles } = useStyles();
  if (isIron) return <TabBar activeRouteName={activeRouteName} onNavigate={onNavigate} accessory={accessory} />;
  const section = navigationSection(activeRouteName);
  return <SafeAreaView style={styles.bottomSafe} edges={["bottom", "left", "right"]}>
    <View style={styles.bottomBar}>
      {tabRoutes.map((route) => {
        const selected = section === route.name;
        const Icon = route.Icon;
        const tint = selected ? palette.ink : palette.muted;
        return <Pressable key={route.key} accessibilityRole="button" accessibilityLabel={route.label} accessibilityState={{ selected }} onPress={() => onNavigate(route)} style={pressableFeedback([styles.bottomItem, selected && styles.bottomItemActive])}><Icon size={22} color={tint} /><Text style={[styles.bottomLabel, selected && styles.menuItemTextActive]}>{route.label}</Text></Pressable>;
      })}
    </View>
  </SafeAreaView>;
}

/**
 * The phones' tab bar: a solid pill floating 16 pt from the sides. The page ends behind its lower
 * half, so nothing shows through or under it. The selected tab gets an accent icon and label on an
 * accent-soft pill.
 */
function TabBar({ activeRouteName, onNavigate, accessory }: { activeRouteName: CurrentRouteName; onNavigate: (destination: Destination) => void; accessory?: ReactNode }) {
  const { palette, styles } = useStyles();
  const insets = useSafeAreaInsets();
  const section = ironSection(activeRouteName);
  // With a workout running the backing reaches up behind the strip, so the page never shows between the two.
  const workoutRunning = useFitnessStore((state) => Boolean(state.activeWorkout)) && Boolean(accessory);
  return (
    <View style={[styles.tabBarWrap, { paddingBottom: Math.max(insets.bottom - 8, 0) + spacing.sm }]}>
      <View style={[styles.tabBarFloor, workoutRunning ? { top: 0 } : { height: Math.max(insets.bottom - 8, 0) + spacing.sm + 30 }]} />
      {accessory}
      <View accessibilityRole="tablist" style={styles.tabBar}>
        {ironTabs.map((route) => {
          const selected = section === route.name;
          const Icon = route.Icon;
          const tint = selected ? palette.accent : palette.muted;
          return (
            <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={route.label} accessibilityState={{ selected }} onPress={() => onNavigate(route)} style={pressableFeedback([styles.tabItem, selected && styles.tabItemActive])}>
              <Icon size={22} color={tint} strokeWidth={selected ? 2.4 : 2} />
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.tabLabel, { color: tint }]}>{route.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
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
      {moreRoutes.map((destination) => <DestinationButton key={destination.key} destination={destination} onNavigate={onNavigate} />)}
    </View>
  </Modal>;
}


/** The phones never show a centred spinner: skeleton rows where the first screen will draw. */
function LaunchSkeleton() {
  const { styles } = useStyles();
  return <SafeAreaView style={styles.skeleton} edges={["top", "left", "right", "bottom"]} accessibilityLabel="Loading your training" accessibilityRole="progressbar">
    <View style={[styles.skeletonBar, { width: "36%", height: 14 }]} />
    <View style={[styles.skeletonBar, { width: "52%", height: 34 }]} />
    <View style={styles.skeletonCard}>
      <View style={[styles.skeletonBar, { width: "45%", height: 12 }]} />
      <View style={[styles.skeletonBar, { width: "70%", height: 26 }]} />
      <View style={[styles.skeletonBar, { height: 50, borderRadius: hybridMetrics.radius }]} />
    </View>
    <View style={styles.skeletonCard}>{[0, 1, 2].map((index) => <View key={index} style={[styles.skeletonBar, { height: 18 }]} />)}</View>
    <Text style={styles.skeletonCaption}>Loading your training…</Text>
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
  skeleton: { flex: 1, backgroundColor: palette.background, paddingHorizontal: hybridMetrics.margin, paddingTop: spacing.xxl, gap: spacing.lg },
  skeletonBar: { height: 20, borderRadius: 6, backgroundColor: palette.surfaceAlt },
  skeletonCard: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg, gap: spacing.md },
  skeletonCaption: { color: palette.muted, ...hybridType.footnote, textAlign: "center" },
  tabBarWrap: { position: "absolute", left: 0, right: 0, bottom: 0, gap: spacing.sm, paddingHorizontal: hybridMetrics.margin, pointerEvents: "box-none" },
  tabBarFloor: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: palette.background },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginHorizontal: hybridMetrics.margin, marginTop: spacing.xs, marginBottom: spacing.sm, paddingLeft: spacing.lg, borderRadius: hybridMetrics.radius, backgroundColor: palette.surface },
  noticeCopy: { flex: 1, minWidth: 0, gap: 2, paddingVertical: spacing.md, paddingRight: spacing.sm },
  noticeText: { color: palette.ink, ...hybridType.callout },
  noticeDetail: { color: palette.muted, ...hybridType.footnote },
  noticeAction: { minHeight: 32, justifyContent: "center", alignSelf: "flex-start" },
  noticeActionText: { color: palette.accent, ...hybridType.callout, fontWeight: "600" },
  noticeClose: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  tabBar: {
    flexDirection: "row", padding: 4, gap: 2, borderRadius: 32, backgroundColor: palette.tabBar,
    borderWidth: StyleSheet.hairlineWidth, borderColor: palette.border,
    shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6
  },
  tabItem: { flex: 1, minHeight: 52, borderRadius: 28, alignItems: "center", justifyContent: "center", gap: 2 },
  tabItemActive: { backgroundColor: palette.accentSoft },
  tabLabel: { fontSize: 10, lineHeight: 13, fontWeight: "600" },
  largeHeader: { flexDirection: "row", alignItems: "flex-end", gap: spacing.md, paddingHorizontal: hybridMetrics.margin, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  largeHeaderText: { flex: 1, minWidth: 0 },
  headerOverline: { color: palette.muted, ...hybridType.footnote, fontWeight: "600" },
  largeTitle: { color: palette.ink, ...hybridType.largeTitle },
  pushedHeader: { minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.sm },
  backButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pushedTitle: { flex: 1, textAlign: "center", color: palette.ink, ...hybridType.headline },
  accountButton: { borderRadius: 999, ...iron({ minWidth: 44, minHeight: 44, alignItems: "flex-end" as const, justifyContent: "center" as const }) },
  accountBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: palette.overlay },
  accountMenu: { position: "absolute", right: spacing.md, width: 232, maxWidth: "90%", paddingBottom: spacing.xs, borderRadius: isIron ? hybridMetrics.radius : 16, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, overflow: "hidden" },
  accountWho: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: palette.border, marginBottom: spacing.xs, gap: 2 },
  accountName: { color: palette.ink, fontSize: 15, fontWeight: "700" },
  accountEmail: { color: palette.muted, fontSize: 12 },
  bottomItem: { flex: 1, minWidth: 44, minHeight: 56, borderRadius: 8, alignItems: "center", justifyContent: "center", gap: 4, ...iron({ borderRadius: 0 }) },
  bottomItemActive: { backgroundColor: palette.accentSoft, ...iron({ backgroundColor: "transparent" }) },
  bottomLabel: { color: palette.muted, fontSize: 11, fontWeight: "800", ...iron({ ...hybridType.label }) },
  sidebarGroup: { color: palette.muted, fontSize: 12, fontWeight: "800", padding: spacing.md },
  headerSafe: {
    backgroundColor: palette.surface,
    borderBottomColor: palette.border,
    borderBottomWidth: 1,
    ...iron({ backgroundColor: palette.background, borderBottomWidth: 0 })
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
    ...iron({ minHeight: 52, paddingHorizontal: hybridMetrics.margin })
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
    ...iron({ ...hybridType.headline })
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
