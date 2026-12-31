# Handoff: replace Iron with the Hybrid redesign (Ember light, Blaze dark)

## 1. Goal

The phone apps' **Iron** look is replaced, end to end, by the **Hybrid** design from the redesign canvas.

Everything Iron owns changes:
- colours
- type
- navigation and tabs
- screen layouts
- the workout logger
- the completion screen
- the Live Activity

The Hybrid is coloured **Ember** in light mode and **Blaze** in dark mode.

**What stays the same:**
- **Classic look and the website:** the Classic look (the website's look) and the Iron/Classic switch in Settings both stay. The web app is untouched.
- **Data:** the Supabase schema, stores, services and APIs. Every number on the new screens already exists in the app: verdicts, Performance Points, e1RM, targets, rest and plans.
- **Features:** splits, guided targets, supersets, swaps, notes, machine tags and photos, nutrition, body tape and map, leaderboards, invites, split sync and import. Some move or get a new layout, but none are removed.

### Design source of truth

Canvas: https://claude.ai/artifact/MP56bZkxo76EFahWBHEbCr

| Canvas page | What it holds |
|---|---|
| `#page-hybrid` (6 · Hybrid) | The Hybrid itself: Today, Logging a set, Resting, Lock Screen, Workout complete, Progress. Light green, plus dark versions of the logger and rest screens. |
| `#page-ember` (7 · Ember + Blaze) | The same six screens in the final colours. **Build from these.** |
| `#page-screens` (2 · All screens), "A · Native" row | The Hybrid's frame. It is the spec for every screen the Hybrid page doesn't draw (see section 7). |
| `#page-systems`, `System-A` board | Native's type scale, spacing, radii, motion, haptics and accessibility rules. The Hybrid inherits all of them. |
| `IA` board (4 · Information architecture) | The four-tab map, where today's screens go, and which features exist vs need building. |
| `Recommendation` board | What the Hybrid takes from each direction, and why. |

Each board is a static HTML file with exact pixel sizes. Read the board for any measurement this doc doesn't give.

The phone frame is 390 × 844 pt, so 1 px on the board = 1 pt in React Native.

### What the Hybrid takes from each direction

| From | What |
|---|---|
| **A · Native** | The frame: four tabs, grouped inset lists, SF Pro system type, large titles, sheets, Swift Charts-style lines, full Dynamic Type. |
| **C · Thumb** | The logger: exercise info on top and controls in the bottom third, big − / + steppers, the main button turns into the rest timer, logging from the Lock Screen. |
| **D · Coach** | Plain-sentence answers on Today, Progress and Complete, built by rules from existing verdicts and points. |
| **B · Iron** | The big record number on Complete (272). |
| **E · Ledger** | The three-bar plate glyph that marks records, and the "vs last" column beside each set. |

## 2. Iron vs Hybrid at a glance

| | Iron today | Hybrid |
|---|---|---|
| Colours | `#FF5B14` on near-black; light mode `#F3F3EF` | Ember `#C2410C` on warm paper (light), Blaze `#FF7A2E` on warm charcoal (dark) |
| Type | Avenir Next Condensed caps for labels, numbers and buttons | SF Pro (system) everywhere. Sentence case, no uppercase except small overlines. |
| Surfaces | Hairlines, 6 pt radius, no cards | Grouped inset cards, 14 pt radius; 22 pt on stepper wells |
| Tabs | Train · Lifts · Log · Crew (+ More) | **Today · History · Progress · Friends**; Profile behind the avatar |
| Starting a workout | Record / Train screens, guided page or flow | One Start Workout button on Today, or the Start sheet |
| Logging | Two loggers (guided page, flow screen with dial) | **One** logger: exercise chips, set table, bottom-third console |
| Rest | Rest ring or strip | The main button becomes the timer, with −15 and +15 beside it |
| After Finish | Workout summary page | Completion sheet: a sentence, the record number, a comparison list |
| Progress | Sub-tabs: Strength / Body / Bulk / Nutrition | One page: 7/30/365 answer → Lifts → Records → Body |

## 3. Foundations

### 3.1 Colour

`ThemePalette` keys are in `src/utils/theme.ts`; the Iron palettes are in `src/utils/ironTheme.ts`.

| Role | `ThemePalette` key | Ember (light) | Blaze (dark) |
|---|---|---|---|
| Background | `background` | `#F4F1EC` | `#110D0A` |
| Card | `surface` | `#FFFFFF` | `#1F1915` |
| Fill (stepper buttons, chips, segmented track) | `surfaceAlt` | `#ECE6DD` | `#2D2520` |
| Text | `ink` | `#1A1714` | `#FBF4EC` |
| Secondary text | `muted` | `#6D665E` | `#A8988A` |
| Separator | `border` | `#DDD6CC` | `#3A3029` |
| Accent text, checks, chart lines | `accent` | `#C2410C` | `#FF7A2E` |
| Current-set row, verdict tint | `accentSoft` | `#FBE6DA` | `#3A2113` |
| Button fill | `action` | `#C2410C` | `#FF7A2E` |
| Text on button | `onAction` | `#FFFFFF` | `#1F0D00` |
| Success / warning / danger | unchanged | `#177245` / `#925500` / `#C4213A` | `#7BCF9A` / `#F6C66E` / `#FF4D5E` |

Two more values are needed:
- **Tertiary** (dashed previous-period line, empty plate bar): Ember `#958D84`, Blaze `#85776A`. Add a `tertiary` key or derive it from `muted`.
- **Tab bar:** the background at 86% opacity with a blur. In dark mode use the card colour, `rgba(31,25,21,0.86)`.

Code changes:
- Replace `ironOrange` with `emberOrange = "#C2410C"` and `blazeOrange = "#FF7A2E"`.
- The light-mode button text flips from Iron's black to white. Anything that hard-codes a dark colour on `palette.action` instead of using `palette.onAction` must be fixed.

Contrast is checked by `ironTheme.test.ts`. All of these pass its 4.5:1 rule:

| Pair | Ember | Blaze |
|---|---|---|
| Button text on button | 5.18 | 7.24 |
| Secondary on background / card | 5.02 / 5.66 | 6.93 / 6.23 |
| Accent on background / card | **4.60** / 5.18 | 7.44 / 6.68 |
| Danger on background / card | 5.14 / 5.79 | 5.96 / 5.36 |

Accent on background (4.60) is the closest to the limit. Don't make `#C2410C` lighter or `#F4F1EC` darker.

### 3.2 Type

**Iron's condensed type is retired.**
- Delete `ironFont` and replace `ironType` with the system scale below.
- Remove every `textTransform: "uppercase"` except the small overlines.
- Keep the Android fallback in mind: Roboto, not "sans-serif-condensed".

| Token | Size / line height, weight | Used for |
|---|---|---|
| `largeTitle` | 34 / 41 Bold | Today, Progress, History, Friends titles |
| `title1` | 28 / 34 Bold | Exercise name in the logger, Complete headline |
| `title2` | 22 / 28 Bold | Section heads on pushed pages |
| `headline` | 17 / 22 Semibold | Row titles, buttons, "Set 2" |
| `body` | 17 / 22 Regular | Body copy |
| `callout` | 15 / 20 Regular | "Last time…", the reason line, secondary rows |
| `footnote` | 13 / 18 Regular | Row subtitles, captions, stat labels |
| `overline` | 12 / 16 Semibold, uppercase, letter spacing 0.4 | "UP NEXT · SCHEDULED TODAY", "NEW BEST · BENCH PRESS" |
| `setValue` | 19 Semibold, tabular | Set table "215 × 8" |
| `stepper` | 36 Bold, tabular, letter spacing −0.5 | Weight and reps in the console |
| `timer` | 34 Bold, tabular | Rest time in the main button |
| `record` | 64 Heavy (800), tabular, letter spacing −2, line height 1 | The record number on Complete |

All numbers use `fontVariant: ["tabular-nums"]`. Everything scales with Dynamic Type, but cap `stepper`, `timer` and `record` at 1.2× (keep `ironNumberScaleCap`). At accessibility sizes the set table switches to stacked rows.

### 3.3 Spacing, shape and touch targets

| Token | Value |
|---|---|
| Screen margin | 16 pt; 20 pt for the logger's title block |
| Rhythm | 8 pt grid |
| Card (grouped list) radius | 14 pt |
| Stepper well radius | 22 pt; buttons inside it 18 pt |
| Main button | 64 pt tall, 14 pt radius in the logger; 50 pt elsewhere |
| Chips | 32 pt tall, 16 pt radius |
| Minimum row and touch target | 44 pt |
| Separators | 0.5 pt, inset 16 pt from the leading edge |

Replace `ironMetrics` (`radius: 6`, `chipRadius: 4`) and `ironHairline` with these. Cards replace hairline rows.

### 3.4 Shared components

Build or rework these in `src/components/`:

1. **`TabBar` (Liquid Glass style).**
   - Floats 16 pt from the sides and bottom.
   - Four items: Today, History, Progress, Friends.
   - The selected item gets an accent icon and label on an `accentSoft` pill.
   - Replaces `ironTabs` in `App.tsx`.
2. **`WorkoutAccessory`.** This is `WorkoutStrip.tsx` restyled.
   - While a workout runs, it rides above the tab bar on every tab.
   - It shows lift · set · rest left. Tap opens the logger.
   - It minimises on scroll.
3. **`GroupedList` / `ListRow`.**
   - A white card with an inset separator.
   - A row has a title, a subtitle line, a trailing value or verdict, and a chevron.
   - It replaces Iron's hairline rows.
4. **`SegmentedControl`.**
   - The 7 days · 30 days · 365 days style: a fill-colour track with a white or card thumb.
   - Restyle the existing component.
5. **`ExerciseChips`.**
   - A horizontal strip at the top of the logger, one chip per exercise.
   - The current exercise is an accent-filled chip. Done exercises get a check.
   - It can reuse `PlanChips.tsx` logic.
6. **`SetTable`.**
   - Columns 28 pt | flexible | 84 pt | 36 pt: set label (W, 1, 2…) | weight × reps | "vs last" column | status.
   - Status is a filled accent check when done, an empty 1.5 pt ring when pending, or "NOW".
   - The current row is tinted `accentSoft`. Rows are 46 pt.
7. **`Stepper`.**
   - A 22 pt-radius well with − and + buttons (64 × 64, 18 pt radius, `surfaceAlt`) on either side of a centred label and value.
   - Haptic selection tick on each step.
8. **`MainActionButton`.**
   - Idle state: "✓ Log 215 × 7".
   - Resting state: the timer. It shows "1:10" and "Resting · tap to skip" with a progress bar along its bottom edge. −15 and +15 buttons sit on either side.
   - Haptic success when a set is logged; warning at 10 s of rest left.
9. **`PlateGlyph`** (E's mark). Three 4 × 18 bars with 1.5 pt radius:
   - ink = the record lift
   - accent = this session
   - a dashed tertiary outline = the next target

   It marks records, wherever a "new best" or record appears. It is a 17 × 18 SVG; reuse `LogoMark.tsx` proportions.
10. **`AnswerCard`.** An overline question, then a 20 pt Semibold sentence, then an optional chart.
11. **`LineChart` restyle** (`LineGraph.tsx`). Swift Charts look:
    - accent line for this period
    - dashed tertiary line for the previous period
    - light grid
    - a dot on the last point
    - scrubbing shows a vertical rule
    - add a caption ("Solid line: last 30 days. Dashed: the 30 before.")

## 4. Navigation and information architecture

### Tabs

Change `ironTabs` in `App.tsx` from Train · Lifts · Log · Crew to:

| Tab | Route | Icon |
|---|---|---|
| Today | `Home` | house |
| History | `Logs` | calendar |
| Progress | `Progress` | trend line |
| Friends | `Social` | two people |

**Profile:**
- The initials avatar at the top right of Today and Progress pushes **Profile** (`Settings`).
- It replaces the account pop-over and the More menu on phones.

### The workout is a full-screen modal

- **Opening:** Start Workout opens the logger full screen.
- **Leaving:**
  - Swiping down or tapping the chevron minimises it into `WorkoutAccessory`.
  - Finish opens the completion sheet.
- **Routes:**
  - Keep the `FlowWorkout` route, using its `headerShown: false` full-screen presentation, but render the new logger there.
  - `ActiveWorkout` (the guided page) redirects to it on phones.
  - `workoutRoute()` returns `FlowWorkout` on phones whatever the flow setting.

### Where today's screens go

| Today (Iron) | Becomes |
|---|---|
| Record tab / `RecordScreen` | Removed from tabs. Start lives on Today and in the accessory. Weigh-in moves to Today → Body check-in. Quick log becomes "Log one exercise" in the Start sheet. |
| `GuidedWorkoutScreen` and the flow screen | One logger (section 5.2). Flow's dial survives as an option in Profile → Logging style. |
| `WorkoutSummaryScreen` | The completion sheet after Finish (5.5). From History it opens the same layout as a pushed page. |
| `ProgressTabs` (Strength / Body / Bulk / Nutrition) | One Progress page (5.6). Bulk becomes the period comparison. Body and Nutrition become sections. |
| `ExerciseScreen` (catalog, in More) | Browsing moves to the Add Exercise sheet and Progress → Lifts. |
| `SocialScreen` | Friends tab. Opens on your best lift's leaderboard. The exercise-chip grid becomes one picker. |
| `SettingsScreen` | Profile, as a native pushed page with grouped lists. |
| `NutritionScreen` | Stays a pushed page. Reached from a Nutrition row on Today and a Nutrition section on Progress. No Hybrid drawing, so it gets the section 7 treatment. |

Deep links in `appNavigation.ts` keep working. Old paths still resolve, so `/record` should open Today.

## 5. The six designed screens

Sizes and copy below come from the `Ember/*.dc.html` boards. Their data sources are existing store and service functions.

### 5.1 Today (`Ember/home`) → `HomeScreen.tsx`

1. **Header.**
   - The date overline ("SUNDAY, DEC 13", 13 pt secondary) above a "Today" large title.
   - The initials avatar (32 pt circle, fill colour) at the top right pushes Profile.
2. **Up next card** (radius 14, padding 16).
   - Overline: "UP NEXT · SCHEDULED TODAY".
   - The session name in `title1`: "Push · Heavy".
   - **The coach sentence (new)**, 17 pt: "Bench is ready for **215 × 8**. You hit 7 reps last time." The target comes from the guided prescription for the first exercise (`buildGuidedPrescription`); "last time" comes from the previous session of that exercise.
   - A footnote: "5 exercises · about 55 min · targets from your last 3 sessions".
   - **Start Workout:** a 50 pt accent button with a play icon.
   - **Choose another:** an accent text button that opens the Start sheet.
3. **This week.**
   - A section head with "Edit split" on the right, which opens `SplitEditorSheet`.
   - Below it, a row of 7 day dots:
     - filled accent with a check = trained
     - ringed accent with the date = today
     - fill colour = rest or future
4. **Since last week.** A grouped list of up to two highlights from verdicts, for example:
   - "Back Squat · New best · 312 lb e1RM · Tue" with a plate glyph and a trophy icon
   - "Barbell Row · Improved · 228 lb e1RM · Thu" with a trend icon
5. **Body** (from Native's Start board, dropped from the Hybrid drawing but kept).
   - A "Bodyweight · last weigh-in Fri · 180.4 lb" row with **Check in**, which opens the Body check-in sheet.
   - The existing `NutritionRow` sits under it as a grouped row.
6. **Tab bar.**

If a workout is running when the app opens, open the logger directly.

### 5.2 Logging a set (`Ember/active`) → new `WorkoutLogger`, replacing the flow and guided loggers

From the top:

1. **Header row** (54 pt top inset).
   - A minimise chevron in a 44 pt white circle.
   - In the middle, "Push · Heavy" (15 Semibold) over "18:42 · 4 of 16 sets" (13 secondary, tabular).
   - **Finish:** a 36 pt accent pill.
2. **`ExerciseChips`:** Bench · Incline DB · Cable Fly · Pushdown · Skull. Tapping one switches exercise. Long press reorders, swaps or pairs a superset (the `PlanChips` actions).
3. **Title block.**
   - "Bench Press" in `title1`.
   - Under it, a **last time card** that opens every earlier session: "Last time · 5 days ago" over "210 lb × 7, 6, 5". No suggested weight or reps (changed 2026-12-31).
4. **`SetTable` card.**
   - Warm-up row: "W · 135 × 8 · warm-up".
   - Done sets: show a check. The "vs last" column shows the plate glyph for a new best, "= last" for matching, or +/− reps.
   - The current set is tinted and says NOW. Pending sets are greyed with an empty ring.
   - Tapping a done set opens Set options to edit it.
5. **Then.** The next two exercises as plain secondary rows: "Then · Incline Dumbbell Press … 65 × 10".
6. **Console** (pinned to the bottom, background colour, top separator, 34 pt bottom inset).
   - "**Set 2**" on the left. The plate note on the right: "prefilled · 45 + 35 + 5 a side" (from the existing load visuals).
   - A Weight `Stepper`: 215 lb, stepping by the exercise's increment.
   - A Reps `Stepper`: 7.
   - A row with a 64 pt "⋯" button and the `MainActionButton`, "✓ Log 215 × 7". The ⋯ button opens the Set options sheet: warm-up, drop set, note, plate calculator, machine tag and photo, remove.
   - **Prefilled targets make a matching set one tap.**

Notes:
- Logging starts the rest timer automatically, and finishing an exercise moves to the next one.
- What carries over from the current loggers: `FlowSetLogger`, `VisualSetComposer`, `FlowLoadGhost`, machine photos and notes. Their **logic** is reused; their **layout** is not.
- The flow dial stays available as Profile → Logging style → "Dial".
- VoiceOver should read "Set 2, 215 pounds, 7 reps, previous 210 by 7".

### 5.3 Resting (`Ember/rest`) → same `WorkoutLogger`, rest state

The top half is unchanged: the logged set gets its check and NOW moves to the next row. The console changes:
- **Next card.** "Next · set 3" on the left and **210 × 6** (20 Bold) on the right. Below them, the **reason line** (13 secondary): "5 lb lighter because set 2 came in 2 reps under set 1."
  - Build it from the existing target recalculation, using the "reps" and "load" outcomes in `evaluateGuidedAchievement` / `buildGuidedRecommendation`.
  - With no change, show "Same as set 2".
- **Timer row.** "−15" (64 pt fill button), the `MainActionButton` in its rest state ("1:10 / Resting · tap to skip" with an accent progress bar), and "+15".
- When rest ends, the button returns to "✓ Log 210 × 6" with a haptic.

Rest time and the timer come from the existing `rest-timer` module.

### 5.4 Lock Screen Live Activity (`Ember/elsewhere`) → `targets/workout-activity/`

The structure exists already: `LogWorkoutSetIntent` and `SkipWorkoutRestIntent`. Restyle it to match the board:
- **Top row:** the plate glyph, "Bench Press · set 3 next" (15 Semibold) over "Push · Heavy · 4 of 16 sets" (13 secondary), and the rest time **1:10** in accent (28 Bold) on the right.
- **Progress bar:** an accent bar on a separator-coloured track.
- **Buttons:** "+15 s" (fill-colour pill) and "**Log 210 × 6**" (accent pill, wider). Log runs `LogWorkoutSetIntent` with the prefilled target.
- **Colours:** Blaze in both modes, since the Lock Screen is dark. Replace the `Iron` enum in `WorkoutActivityWidget.swift`:

```swift
private enum Hybrid {
  static let background = Color(red: 17 / 255, green: 13 / 255, blue: 10 / 255)   // #110D0A
  static let card = Color(red: 31 / 255, green: 25 / 255, blue: 21 / 255)         // #1F1915
  static let action = Color(red: 1, green: 122 / 255, blue: 46 / 255)              // #FF7A2E
  static let onAction = Color(red: 31 / 255, green: 13 / 255, blue: 0)             // #1F0D00
  static let ink = Color(red: 251 / 255, green: 244 / 255, blue: 236 / 255)        // #FBF4EC
  static let muted = Color(red: 168 / 255, green: 152 / 255, blue: 138 / 255)      // #A8988A
  static let rule = Color(red: 58 / 255, green: 48 / 255, blue: 41 / 255)          // #3A3029
}
```

- **Fonts:** use `.system` instead of `AvenirNextCondensed-*`: `.system(size: 28, weight: .bold).monospacedDigit()` for the timer.
- **Dynamic Island:** compact = glyph + timer. Expanded = the same rows as the Lock Screen.
- **Rebuild:** this needs a native rebuild.

### 5.5 Workout complete (`Ember/complete`) → `WorkoutSummaryScreen.tsx`, presented as a sheet on Finish

1. **Overline:** "PUSH · HEAVY · SUNDAY, DEC 13".
2. **Headline sentence** (`title1`): "Your best bench yet, and three more lifts moved up."
   - Rules over the session's verdicts: lead with the top `new_best` if there is one, then count the `improved`.
   - No improvements: "Steady session. Every lift held its line."
   - First session: "First session logged. Next time has targets."
3. **Record card** (shown only with a `new_best`).
   - Overline: "NEW BEST · BENCH PRESS".
   - **272** in `record` type, followed by "lb e1RM" (17 secondary).
   - A plate glyph at the right.
   - "215 × 8 beat your 266 from Dec 6" (15 secondary).
4. **Stats row:** three columns, each with a value (20 Bold) and a label (13 secondary):
   - 52:14 · Duration
   - 16 · Working sets
   - 18,640 · Volume, lb

   Points can replace Volume if preferred; the current screen shows Points.
5. **Compared with your last 3 sessions.** A grouped list:
   - Each row shows the exercise, all its sets as a footnote ("215×8 · 215×6 · 210×6"), and the verdict on the right.
   - Verdicts are accent "New best" with a plate glyph, accent "Improved", or secondary "Steady" or "Under".
6. **Footer:** a "Share" fill button (opens the share card) and a "Done" accent button (dismisses to Today).

From History, the same layout opens as a pushed page without Done.

### 5.6 Progress (`Ember/progress`) → `ProgressScreen.tsx` + `ProgressTabs.tsx`

1. **Header:** a "Progress" large title with the avatar.
2. **`SegmentedControl`:** 7 days · 30 days · 365 days (default 30). This replaces the Strength / Body / Bulk / Nutrition tabs.
3. **`AnswerCard`.**
   - Overline: "AM I GETTING STRONGER?"
   - The sentence: "Yes. 4 of 5 main lifts are up, and points rose 6.4%." It comes from `growthReport` / `bulkAnalyticsService` for the period against the one before.
   - The other answers: "Mostly. …" / "Not this month. …" / "Too early to tell: log 3 sessions".
   - Below the sentence, the period chart: solid accent for this period, dashed tertiary for the one before.
4. **Lifts.** A section head with "See all", then a grouped list. Each row:
   - the name with "e1RM 272 lb" under it
   - a sparkline
   - the change in accent ("+18")
   - a chevron that pushes the **Exercise detail** page (section 7)
5. **Records.** A section head with "All 6", then a grouped list. Each row shows "Bench Press · 272 lb e1RM · today" with a plate glyph. "All" pushes the Records page.
6. **Below Records** (not drawn on the Hybrid board; the IA puts them here):
   - **Consistency:** the week streak and sessions per week.
   - **Body:** a weight trend, the tape, and the body map (`BodyProgressScreen`, `TapeOverview`, `BodyFigure`).
   - **Nutrition:** `NutritionProgressScreen`, as a section.
   - All three are grouped cards in the same style.

## 6. Plain-sentence rules (D · Coach)

All sentences are built by deterministic rules over data that already exists: verdict kinds `first | new_best | improved | steady | under`, Performance Points, e1RM, targets and rest. Put them in one place, for example `src/services/strength/answers.ts`, with unit tests for every branch.

**No AI, no network.** Each sentence must:
- name the lift
- quote a real number
- fit in two lines at the default text size

| Where | Example | Built from |
|---|---|---|
| Today | "Bench is ready for 215 × 8. You hit 7 reps last time." | Next session's first exercise prescription and last result |
| Rest | "5 lb lighter because set 2 came in 2 reps under set 1." | The target recalculation after the logged set |
| Complete | "Your best bench yet, and three more lifts moved up." | The session's verdicts |
| Progress | "Yes. 4 of 5 main lifts are up, and points rose 6.4%." | Period vs previous period across main lifts and points |

## 7. Screens without a Hybrid drawing

**Rule:** use the **A · Native** board for that screen as the layout, in Ember / Blaze colours with section 3's type and components. All boards are on `#page-screens`.

| Screen | Native board | App file | Key points |
|---|---|---|---|
| Start sheet | `A/start` | new sheet (from `RecordScreen` / `HomeScreen`) | "YOUR SPLIT" list with the next day marked "Up next", then "OTHER": Empty workout · Log one exercise |
| Add exercises | `A/picker` | `SearchableExercisePicker.tsx` | Sheet with Cancel / New. Search with "62 exercises". Muscle chips. "CHEST · RECENT FIRST" list showing the last-logged date. Multi-select "Add 2 Exercises". |
| History | `A/history` | `LogsScreen.tsx` | Month calendar with trained-day dots. "10 workouts · 3 records". Sessions grouped by week, each with a plate glyph when it held a record. Swipe to delete. Edit stays. |
| Exercise detail | `A/exercise` | `ExerciseScreen.tsx` + `AnalyticsScreen.tsx` | e1RM · Points · Volume · Best set segmented control. Big number in `record` type. Scrubbable chart with 1M–All. Best / Latest / Since row. Rep-max table. |
| Records | `A/records` | new page | Recent · By lift · Rep maxes. "6 records in 30 days". Rows with the source set and the change ("+6 lb"). |
| Friends | `A/friends` | `SocialScreen.tsx` | Leaderboards · Friends · Invites segments. Best-lift leaderboard with "You" highlighted and the free-weights-only note. Split sync. Invite. |
| Profile | `A/settings` | `SettingsScreen.tsx` | Avatar header showing "162 workouts since Feb · synced". Training section (split, logging style, rest, progression). Units section. Data and account section (import, how points are scored, Log Out). The **Iron / Classic** switch moves here as "Appearance". |
| Body check-in | `A/checkin` | `BodyCheckInScreen.tsx` | Sheet with Save. Big bodyweight with "−0.6 lb from Fri · 7-day average". Optional tape rows that show the last value. |
| Empty state | `A/empty` | `HomeScreen.tsx` | "Load the first plate" plus Start an empty workout. Below it, "Or set up first": pick a split, or import a backup. |
| Loading | `A/loading` | `LaunchSkeleton` and others | Skeleton rows: "Showing saved numbers first, refreshing…" |
| Offline | `A/offline` | `FocusShell` / logger | Bottom banner "Offline · 6 sets saved on this iPhone. They sync when you reconnect." |
| **Not on the canvas** | none | `NutritionScreen`, `FoodSheet`, `DaySheets`, `GoalSheet`, `BodyweightScreen`, `BodyMeasurementsScreen`, `BulkAnalyticsScreen`, `AuthScreen`, `MachineProfilePanel`, `MachinePhoto` | Apply the system: large title, grouped cards, section 3's type, Ember / Blaze colours. No new layout decisions. Flag anything that doesn't fit. |

`ironNutritionUi.tsx` exists only to restyle nutrition for Iron. Fold it into the system components, then delete it.

## 8. What gets removed

- **Iron's condensed type and metrics:** `ironFont`, the current `ironType`, `ironMetrics.radius/chipRadius` and `ironHairline` (once every caller has moved to cards).
- **Phone tabs and menus:** the Train · Lifts · Log · Crew tabs, the More menu, the account pop-over and the in-header notice banner.
- **Record as a phone destination.** It stays on web.
- **The guided page on phones,** as a separate logger. `GuidedWorkoutScreen.tsx` keeps serving web.
- **`ProgressTabs` on phones.**
- **Iron's copy in Settings:** "Iron: dark, condensed type, one orange accent…".
- **`app.json` splash `backgroundColor`:** change it from `#0d0d0d` to `#110D0A` (dark) so launch matches Blaze. Needs a native rebuild.

Keep the `isIron` / `iron()` / `ironOr()` plumbing so web keeps Classic. Optionally rename it later, for example to `isPhoneLook`; that's a mechanical rename and not part of this work.

Keep the stored setting value `"iron"`, so no migration is needed. Change the Settings labels to "Hybrid" and "Classic".

## 9. Suggested order of work

Each phase ends with tests green, a device build, and a check in both light and dark mode.

1. **Foundations.**
   - New palettes and type tokens, spacing and radius tokens, and the shared components in section 3.4.
   - Update `ironTheme.test.ts`:
     - `action` becomes `emberOrange` / `blazeOrange`
     - keep the contrast loops
     - add the `record` / `stepper` scale caps
2. **Navigation.** Four tabs, Profile behind the avatar, the workout as a full-screen modal with the accessory, and the deep-link aliases. Update `appNavigation.test.ts` and `AppNavigation.test.ts`.
3. **Logger** (5.2 and 5.3). The biggest phase. Keep `RecordScreen.test.ts` behaviour green: saves, prefills, supersets, offline queue.
4. **Completion sheet** (5.5) and **sentence rules** (section 6), with unit tests.
5. **Today** (5.1) and **Progress** (5.6). Update `ProgressScreen.test.ts`.
6. **Live Activity** (5.4). Native rebuild.
7. **Section 7 screens,** in this order: History, Profile, Friends, Exercise detail, Records, then the rest.
8. **Cleanup** (section 8).

## 10. Verify

```bash
npx vitest run
```

```bash
npx tsc --noEmit
```

On the iPhone, in light and dark mode, walk this path. Tick each step against the `#page-ember` boards.
1. Launch on Today.
2. Start a workout.
3. Log a matching set in one tap.
4. Rest and change the time with −15 / +15.
5. Lock the phone and log from the Lock Screen.
6. Minimise, switch tabs and return via the accessory.
7. Finish and read the completion sheet.
8. Open Progress, then a lift, then Records.
9. Open History and Friends.
10. Open Profile and switch to Classic.

Confirm the website and the Classic look are unchanged.

Also run with the largest Dynamic Type size and with VoiceOver on through the logger.

## 11. Open questions

1. **Points or Volume** in the completion stats row? The design shows Volume and today's app shows Points.
2. **Flow dial:** keep it as an opt-in logging style (the plan above) or drop it?
3. **Twelve of the Hybrid's 18 screens are drawn only as A · Native.** Section 7 says to build them from the Native boards. Mocking them up as Hybrid boards on the canvas first would remove the guesswork, but slows the start.
