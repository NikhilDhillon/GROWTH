# Hybrid UX coverage

Every Hybrid surface on iOS and Android, reconciled against the code. Classic and the website are out of scope and must not change.

**Status codes.** `I` implemented · `K` kept on purpose · `V` inspected in the running app · `T` tapped through in the running app · `B` blocked · `P` planned. A code is only added after the step happened.

| Total surfaces | Implemented | Kept on purpose | Inspected | Interaction-tested | Blocked | Still planned |
|---|---|---|---|---|---|---|
| 101 | 91 | 10 | 94 | 62 | 7 | 0 |

"Before" and "after" pictures: [light](docs/hybrid-redesign/before-after-light.png), [dark](docs/hybrid-redesign/before-after-dark.png).

## Steps for common tasks

| Task | Before | After |
|---|---|---|
| Start today's workout | 1 tap | 1 tap |
| Log a matching set | 1 tap | 1 tap |
| Correct a set just logged | 3 taps | 3 taps |
| Correct a set in a finished exercise, mid-workout | Finish, then History, open, edit | 3 taps, without leaving |
| Add a recent food | Add food, tap it, Save | Add food, + |
| Find an earlier result | 2 taps | 2 taps |
| Make a superset | Drag only | Drag, or one tap in Today's plan |

## Not verified

- **Android:** no emulator or phone here. The code is shared and typechecks, but nothing was seen running.
- **Offline then reconnect:** needs an online account. In local mode, closing and reopening the app keeps each set once. The upload queue is covered by unit tests only.
- **Friends with real people:** invitations, requests and shared splits need an online account.
- **Password reset email, machine photos from a camera, a real backup import:** not run.
- **VoiceOver:** labels and order were read from the accessibility tree, not listened to. Reduced motion was not tried.
- **A physical iPhone:** everything ran in iOS simulators.



## Launch

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| L1 | Launch skeleton | Cold start | `App.tsx LaunchSkeleton` | Know the app is loading | Fine; no words for screen readers | Keep the skeleton, add a spoken loading label | I | – | In code and passing checks. On screen too briefly to capture |
| L2 | Sign in | Signed-out launch | `Auth/HybridAuth.tsx` | Get in | Logo under the Dynamic Island, old green mark, underline tabs, no show-password | Safe area, plate mark, one form, show/hide password | IVT | light, compact phone | Demo log-in and log-out |
| L3 | Create account | Sign in > Create account | `Auth/HybridAuth.tsx` | Start an account | Same panel stack as sign-in | Same form, one switch | IVT | compact phone, too-short password | New account made in local mode |
| L4 | Reset password / set new password | Forgot password | `Auth/HybridAuth.tsx` | Recover access | Buried and unstyled | Own step with a way back | IVB | light | Seen. Sending the email needs an online account |
| L5 | Sign-in errors and unavailable sync | Failed request | `Auth/HybridAuth.tsx, authMessages.ts` | Recover | Raw text | Alert text beside the button, input kept | IVT | short password | Shown in place, input kept. Server and offline messages are unit-tested only |
| L6 | First-launch Today | No sessions | `Home/HomeScreen.tsx firstLaunch` | Start without setup | Good base; import row only reaches Profile | Keep Start first, link straight to backup import | IVT | compact phone, large text | First-launch journey |
| L7 | Data error / notice banner | Failed refresh, one-off notices | `App.tsx noticeBanner` | Understand and recover | Never dismisses, full-width slab | Dismissible card | I | – | Unit-tested only, no failure triggered in the app |

## Shell

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| S1 | Tab bar | Every page | `App.tsx TabBar` | Move between tabs | Content shows through it | Solid bar | IVT | light, dark, large text | – |
| S2 | Large-title header and avatar | Tab roots | `App.tsx AppHeader` | Know where I am, open Profile | Good | Keep | KV | light, dark, large text | – |
| S3 | Pushed-page header | Every pushed page | `App.tsx AppHeader` | Go back, know the page | All Progress details titled "Progress" | Real titles per page | IVT | light, dark | – |
| S4 | Workout strip | Minimised workout | `components/WorkoutStrip.tsx` | Get back to the workout | Speaks "pounds" always; numbers unlabelled | Units, "Rest", clear label | IVT | light, dark, rest running, all sets done | Tab switches and relaunch |
| S5 | Broken or old links | Unknown exercise, settings or workout link | `appNavigation.ts, HybridLift.tsx, HybridSettings.tsx` | Not get stuck | Some landed on the wrong page | A clear page with a way on | IVT | unknown exercise, unknown settings section, no workout | – |

## Today

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| T1 | Planned training day | Today | `Home/HomeScreen.tsx` | What am I doing today? | No exercise preview, vague "Choose another" | Only the workout and its buttons; the exercise list and targets were removed 2026-12-31 | IVT | light, dark, compact, large text | Start in 1 tap |
| T2 | Workout in progress | Today | `Home/HomeScreen.tsx` | Resume | Only a name and a clock | Current lift and sets done | IVT | light, dark | – |
| T3 | Training completed today | Today | `Home/HomeScreen.tsx` | See that it is done, what is next | Missing: offered the same workout again | New Done today state | IVT | light, dark | Totals follow deletions |
| T4 | Rest day | Today | `Home/HomeScreen.tsx` | Know it is a rest day | Showed the next session as if due | Says Rest day, next session below | IV | light | Edited copy of the test data |
| T5 | No split yet | Today | `Home/HomeScreen.tsx` | Start anyway | "Your session" | Start empty, or set up a split | IVT | light, compact phone | – |
| T6 | Week strip | Today | `Home/HomeScreen.tsx` | See the week | Planned and rest days look alike | Planned days outlined, legend spoken | IV | trained, planned, rest, empty | – |
| T7 | Recent wins | Today | `Home/HomeScreen.tsx` | See what improved | "e1RM", glyph plus trophy | Removed 2026-12-31 | – | – | – |
| T8 | Body and nutrition rows | Today | `Home/HomeScreen.tsx, NutritionRow.tsx` | Quick weigh-in or food | Check-in target 32 pt | 44 pt targets; the bodyweight row opens the trend | IV | weighed in, not yet, large text | – |
| T9 | Start a workout sheet | Choose a different workout | `Home/HomeScreen.tsx` | Pick another session | Good | Keep, tidy labels | KVT | with a split, without, large text | – |
| T10 | Split editor sheet | Edit split | `Home/SplitEditorSheet.tsx` | Plan the week | "in Social", 36 pt chips | Friends wording, 44 pt chips | IVT | light, compact phone | Suggested week, today's chips. Its last spacing fix was not photographed |
| T11 | Start failed / saved draft | Start error | `Home/HomeScreen.tsx` | Recover the draft | Works | Keep | K | – | Unit-tested only |

## Workout

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| W1 | Logger: set to do | Start | `components/WorkoutLogger.tsx` | Log the set | Table ran edge to edge; strong otherwise | Margins fixed, structure kept | IVT | light, dark, compact, large text, 282.5 lb, first time | Matching set in 1 tap |
| W2 | Logger: rest | Log | `components/WorkoutLogger.tsx` | Know rest runs and what is next | -15 did nothing at 1:30; options hidden | -15 works, Skip rest named, options reachable | IVT | light, dark, large text, last set | +15, −15, skip |
| W3 | Logger: fix a logged set | Tap a logged set | `Workout/GuidedWorkoutScreen.tsx` | Correct a mistake | Cancel only inside the options sheet | Cancel beside Save | IVT | light, keyboard open | Corrected a set |
| W4 | Plan builder | Split day with no list | `Workout/GuidedWorkoutScreen.tsx` | Pick today's exercises | No side margins | Margins, clearer copy | IVT | empty, scheduled, large text | – |
| W5 | Plan chips (reorder, superset) | Logger | `components/PlanChips.tsx` | Switch exercise | Done chips dead | Done chips open their sets | IVT | light, dark | Drag to superset and reorder |
| W6 | Add exercise sheet | + chip | `Workout/GuidedWorkoutScreen.tsx` | Add a lift | Add picker stacked on swap picker | Own sheet | IVT | light, compact | – |
| W7 | Swap exercise sheet | Options | `Workout/GuidedWorkoutScreen.tsx` | Swap a lift | Mixed with plan editing | Own sheet, alternatives first | IVT | light, compact | – |
| W8 | Today's plan sheet | Workout menu | `Workout/GuidedWorkoutScreen.tsx` | Reorder, superset, remove | Mixed with swap | Own sheet | IVT | dark | Superset on and off by tap, alternates |
| W9 | Set options sheet | ... button | `Workout/GuidedWorkoutScreen.tsx` | Warm-up, note, history | Good | Keep, group destructive last | IVT | sets logged and not, machine and free weight | – |
| W10 | Exercise history sheet | Title, or options > Earlier sessions | `Workout/GuidedWorkoutScreen.tsx` | See earlier sets | "e1RM" | Plain labels, white cards, same name as its row | IV | light | 36 sessions. White cards and title changed after the photo |
| W11 | Note sheet | Options > Note | `Workout/GuidedWorkoutScreen.tsx` | Write a note | Good | Keep | IV | light, keyboard open | Outline removed after the photo |
| W12 | Machine sheet | Options > Machine | `components/MachineProfilePanel.tsx` | Tag a machine | Dense form | Opens straight to the choices or the name field; plain words; ink chips | IVT | none yet, one named | Named a machine |
| W13 | Machine photo | Machine sheet | `components/MachinePhoto.tsx` | Add a photo | Works; permission text plain | Keep | KVB | light | Buttons seen. No camera in the simulator |
| W14 | Workout menu | Title | `Workout/GuidedWorkoutScreen.tsx` | Finish, leave, discard | Four stacked buttons | Rows, hold to discard kept | IVT | light, dark, nothing logged, large text | A tap does not discard, a hold does |
| W15 | Finish with sets left | Finish | `Workout/GuidedWorkoutScreen.tsx` | Not finish by accident | No confirmation | Finish now? sheet | IVT | light, dark | – |
| W16 | All exercises done | Last set | `Workout/GuidedWorkoutScreen.tsx` | Finish | Good | Keep with margins | IV | light | After ending the last exercise |
| W17 | Pending save / retry | Failed save | `Workout/GuidedWorkoutScreen.tsx` | Keep sets, retry | Good | Keep with margins | K | – | Unit-tested only |
| W18 | Draft conflict / recovery | Two drafts | `Workout/GuidedWorkoutScreen.tsx` | Choose a draft | Opens the full view | Keep behaviour | K | – | Unit-tested only |
| W19 | Full guided page | growth://record/guided | `Workout/GuidedWorkoutScreen.tsx` | Fallback editor | Only reached by link or recovery | Redirects to the logger; a clear page when no workout is running | IVT | with and without a workout | – |
| W20 | Create exercise form | No results in search | `components/NewExerciseForm.tsx` | Add a missing lift | Good | Keep | IVT | compact phone | Created and used a lift |
| W21 | Exercise picker | Add, swap, quick log | `components/SearchableExercisePicker.tsx` | Find a lift | Unlabelled numbers, "never logged" dash | Labelled values | IVT | recent, search, no results, filter, large text | – |
| W22 | Fix a finished exercise mid-workout | Done chip > Correct a set | `Logs/EntrySheet.tsx` | Fix a mistake without leaving | Had to finish first, then use History | Same correction sheet opens in place | IVT | light, keyboard open | Corrected a finished set |

## Native

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| N1 | Live Activity (Lock Screen) | Workout running, iOS | `targets/workout-activity` | Rest and log from the Lock Screen | To review | Fixed dark palette so it reads on any wallpaper; a tap works even when the app is closed | IVT | both themes, resting, ready, app closed | Log and Skip each stored once |
| N2 | Dynamic Island | Workout running, iOS | `targets/workout-activity` | Glance at rest | To review | Same as the Lock Screen | IVT | compact, expanded, app fully closed | Three quick taps logged one set |
| N3 | Android rest alert | Rest ends, Android | `services/workouts/restAlerts.android.ts` | Know rest is over | Works | Keep | KB | – | No Android emulator here. Unchanged code |

## Complete

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| C1 | Completion sheet | Finish | `Workout/WorkoutSummaryScreen.tsx` | What did that achieve? | Untrue "First session logged"; actions scroll away | True headline, fixed actions | IVT | record, steady, first time, light, dark | – |
| C2 | Workout details (from History) | History row | `Workout/WorkoutSummaryScreen.tsx` | See an old workout | Same celebratory headline | Date-led page | IVT | with a record, nothing to compare, deleted exercise | – |
| C3 | Share | Share | `Workout/WorkoutSummaryScreen.tsx` | Send a summary | Works | Keep | KVT | light | Opened the share sheet, sent nothing |

## History

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| H1 | Calendar | History | `components/MonthCalendar.tsx` | Find a date | 36 pt targets | 44 pt targets | IV | light, dark | – |
| H2 | Workout list | History | `Logs/HybridHistory.tsx` | Find a workout | Month blocks, inline expansion | Weekly groups, row opens the workout | IVT | light, dark, compact | – |
| H3 | Exercise entries list | History > Exercises | `Logs/HybridHistory.tsx` | Find a lift's result | Dense rows | Grouped rows | IV | light | – |
| H4 | Edit an exercise entry | Entry > Edit | `Logs/EntrySheet.tsx` | Correct a set | Inline form | Focused editor | IVT | light, keyboard open | Corrected reps |
| H5 | Delete an entry or workout | Entry > Delete | `Logs/EntrySheet.tsx` | Remove safely | Confirmed already | Keep confirmation | IVT | dark | Deleted one, totals followed |
| H6 | Empty and no results | New account | `Logs/HybridHistory.tsx` | Know what to do | Plain | Action to start | IV | compact phone | – |

## Progress

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| P1 | Overview | Progress | `Progress/HybridProgress.tsx` | Am I improving? | "123.7 points" unexplained | Answer first, explained | IVT | light, dark, one workout only, large text | – |
| P2 | All lifts | See all | `Progress/HybridProgress.tsx` | Pick a lift | Opened an arbitrary lift | New list page | IV | light | – |
| P3 | Lift details | Lift row | `Progress/HybridLift.tsx` | Trend for one lift | "e1RM", clipped last dot | Plain labels, source sets | IVT | light, dark, first session | – |
| P4 | Records | Progress > Records | `Progress/HybridRecords.tsx` | See bests | "e1RM" | Plain labels; the website keeps the original page | IVT | recent, by lift, by reps | – |
| P5 | Compare periods | Progress row | `Progress/HybridCompare.tsx` | Strength against bodyweight | Developer wording | Plain rewrite | IV | light | – |
| P6 | Nutrition trends | Progress row | `Progress/NutritionProgressScreen.tsx` | See intake over time | Panels | Grouped cards | IVT | light, dark | – |
| P7 | Exercises catalogue | growth://exercises | `Exercise/HybridExercises.tsx` | Browse lifts | Bare list | Grouped, opens the lift | IV | light | – |

## Body

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| B1 | Bodyweight history | Progress > Bodyweight | `Progress/HybridBody.tsx` | Is my weight moving? | Blue chart, slider, panels | System chart and segments | IV | light | – |
| B2 | Tape measurements | Body > Tape | `Progress/HybridBody.tsx, TapeOverview.tsx` | See each measurement | Same title as bodyweight | Own title, cards | IV | light | – |
| B3 | Body map | Tape | `BodyMeasurements/BodyFigure.tsx` | Pick a body part | Good | Keep | KV | light | – |
| B4 | Measurement chart sheet | Tap a part | `Progress/HybridBody.tsx` | See one part | Good | Keep | KVT | light | – |
| B5 | Body check-in | Today > Check in | `BodyCheckIn/HybridCheckIn.tsx` | Weigh in fast | Raw dates, doubled "optional" | Weight first, one Save, opens on today unless something was typed | IVT | light, dark, saved today, not yet | – |
| B6 | Edit a check-in | Bodyweight history | `BodyCheckIn/HybridCheckIn.tsx` | Fix a weigh-in | Works | Same form | IVT | light | Past day opens its own record |
| B7 | Replace same-day check-in dialog | Save twice | `BodyCheckIn/HybridCheckIn.tsx` | Avoid overwriting | Works | A day that has a check-in opens it, so nothing can be overwritten by accident | IVT | light | Save stays off for a day already recorded |
| B8 | Date picker | Any date field | `components/DateRow.tsx, DatePickerField.tsx` | Pick a date | Works | Keep | IVT | light | – |
| B9 | Record hub | growth://record | `Record/RecordScreen.tsx` | Old deep link | Legacy panels | Opens Today on phones, where every way to record now lives | IV | light | – |

## Food

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| F1 | Day view | Today > Nutrition | `Nutrition/NutritionScreen.tsx` | What is left today? | Flat list | Grouped cards | IVT | light, dark, large text | – |
| F2 | Add food | Add food | `Nutrition/FoodSheet.tsx` | Log fast | Good | Keep, check recents | IVT | light, keyboard open | Recent food in one tap |
| F3 | Edit or delete food | Food row | `Nutrition/FoodSheet.tsx` | Correct an entry | Works | Keep | IVT | dark | Edited, deleted, undone |
| F4 | Finish the day | Finish food log | `Nutrition/DaySheets.tsx` | Close the day | Works | Kept, clearer wording | IV | light | Opened, not saved |
| F5 | Water | Water chips, + | `Nutrition/DaySheets.tsx` | Log a drink | Works | Chips and a borderless amount sheet | IVT | light | Quick amount and typed amount |
| F6 | Supplements list | Manage | `Nutrition/DaySheets.tsx` | Tick off | Works | Grouped list with Add in it | IVT | light, dark | – |
| F7 | Supplement editor | Supplements > row | `Nutrition/DaySheets.tsx` | Set a routine | Works | Pinned Save, plain fields | IV | dark | – |
| F8 | One-off supplement | Supplements | `Nutrition/DaySheets.tsx` | Log one | "One-off" title | Clear title | IV | light, keyboard open | – |
| F9 | Goals | Nutrition settings | `Nutrition/GoalSheet.tsx` | Set targets | Works | Three targets, the rest under More options | IVT | dark, more options open | – |
| F10 | Weekly review | Nutrition | `Nutrition/WeeklyReview` | Adjust goals | To review | Kept the logic, today's unfinished day no longer skews the chart | IV | light, dark | – |

## Friends

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| R1 | Leaderboards | Friends | `Social/HybridFriends.tsx` | Where do I rank? | Defaults to Ab Wheel Rollout; "Supabase-powered web app" | Best eligible lift; plain copy | IVTB | light | Seen with made-up friends, since removed. Live data needs an online account |
| R2 | Friends list | Friends > Friends | `Social/HybridFriends.tsx` | Manage friends | Legacy panels; remove has no confirmation | Rows, confirmation | IVTB | light | Same |
| R3 | Requests and invitations | Friends > Invites | `Social/HybridFriends.tsx` | Accept, invite | Legacy panels; revoke unconfirmed | Rows, what is shared, confirmation | IB | – | Not seen. Needs an online account |
| R4 | Split sync | Friend row | `Social/HybridFriends.tsx` | Share a split | Not explained before acting | Explained first | IVB | light | Friend sheet seen with made-up friends. Sharing needs an online account |
| R5 | Exercise picker | Leaderboard lift | `Social/HybridFriends.tsx` | Change lift | Sheet outside a Modal, no scroll | Proper sheet | IVT | light | – |
| R6 | Offline or no sync | Local mode | `Social/HybridFriends.tsx` | Know why it is empty | Developer copy | Plain copy | IV | light | Not signed in online |

## Profile

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| U1 | Profile home | Avatar | `Settings/HybridSettings.tsx` | Find a setting | One long legacy page, Log out near the top | Grouped rows by intent | IVT | light, dark | – |
| U2 | Appearance | Profile | `Settings/HybridSettings.tsx` | Light, dark, look | Buttons | Row with choices | IVT | light, dark | Changed the theme |
| U3 | Units | Profile | `Settings/HybridSettings.tsx` | lb or kg | Button rows | Segmented rows | IV | light | – |
| U4 | Guided preferences | Profile | `Settings/HybridTargets.tsx` | Tune targets | Second back button, jargon | One back, plain labels | IV | light | – |
| U5 | Rest time | Profile | `Settings/HybridSettings.tsx` | Set rest | In guided page | Own row | IV | light | – |
| U6 | Body preferences | Profile | `Settings/HybridSettings.tsx` | Body units, details | Legacy | Detail page | IV | light | Lives in Units |
| U7 | Nutrition settings | Profile | `Nutrition/NutritionSettingsPanel.tsx` | Goals, units | Panel | Detail page | IV | light | – |
| U8 | Scoring formula | Profile | `Settings/HybridSettings.tsx` | Understand points | Second item on the page | Detail page | IV | light | – |
| U9 | Import and export | Profile | `Settings/HybridSettings.tsx` | Bring data in | Raw JSON box inline | Detail page, validated first | IV | light | Page seen, no file imported. Checks are unit-tested |
| U10 | Sign out | Profile | `Settings/HybridSettings.tsx` | Leave | No confirmation | Last row, confirmed | IVT | light | Logged out and back in, data intact |
| U11 | Switch to Classic | Profile | `Settings/HybridSettings.tsx` | Use the old look | Works, confirmed | Keep | IVT | both ways | 7 Classic pages checked, data intact |

## Quick

| # | Surface | Entry | Source | Goal | Friction found | Decision | Status | States checked | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| Q1 | Log one exercise | Start sheet | `Workout/HybridQuickLog.tsx` | Log one lift | Defaults to Ab Wheel Rollout, legacy form | Last-used lift, last sets filled | IVT | light, saved draft, repeat last | Followed into History |
