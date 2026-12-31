import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// The workout Live Activity: the Lock Screen banner and the Dynamic Island while a workout runs.
// Its data (WorkoutActivityAttributes) comes from modules/rest-timer/ios/Shared, its buttons from
// WorkoutActivityIntents.swift. The look follows the app's Hybrid design in dark: neutral charcoal, Blaze orange,
// the system font in sentence case, tabular numbers.

@main
struct GrowthWidgets: WidgetBundle {
  var body: some Widget {
    if #available(iOS 17.0, *) {
      WorkoutLiveActivity()
    }
  }
}

private func rgb(_ hex: UInt32) -> UIColor {
  UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
}

/// The Hybrid's dark set, on the Lock Screen as well as the Dynamic Island. The Lock Screen draws its text in
/// dark mode while a light/dark background follows the system, so adaptive colours left the exercise name
/// near-white on white in light mode. One fixed set reads the same everywhere.
private enum Hybrid {
  static let background = Color(uiColor: rgb(0x0A0A0A))
  static let ink = Color(uiColor: rgb(0xF5F5F5))
  static let muted = Color(uiColor: rgb(0xA3A3A3))
  static let accent = Color(uiColor: rgb(0xFF7A2E))
  static let onAction = Color(uiColor: rgb(0x1F0D00))
  static let surfaceAlt = Color(uiColor: rgb(0x262626))
}

private let flowURL = URL(string: "growth://record/flow")

@available(iOS 17.0, *)
struct WorkoutLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
      LockScreenView(attributes: context.attributes, state: context.state, stale: context.isStale)
        .activityBackgroundTint(Hybrid.background)
        .activitySystemActionForegroundColor(Hybrid.ink)
        .widgetURL(flowURL)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Image(systemName: "dumbbell.fill")
            .font(.system(size: 18, weight: .semibold))
            .foregroundStyle(Hybrid.accent)
            .padding(.leading, 6)
            .accessibilityHidden(true)
        }
        DynamicIslandExpandedRegion(.trailing) {
          ClockText(attributes: context.attributes, state: context.state, stale: context.isStale, size: 26)
            .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
              Text(context.state.exercise)
                .font(.system(size: 17, weight: .semibold)).foregroundStyle(Hybrid.ink).lineLimit(1).minimumScaleFactor(0.7)
              Spacer(minLength: 4)
              Text(context.state.setLabel)
                .font(.system(size: 13, weight: .medium)).monospacedDigit().foregroundStyle(Hybrid.muted).lineLimit(1)
            }
            ActionRow(state: context.state, stale: context.isStale, compact: true)
          }
          .padding(.horizontal, 4)
        }
      } compactLeading: {
        Image(systemName: "dumbbell.fill")
          .foregroundStyle(Hybrid.accent)
          .accessibilityLabel("Workout")
      } compactTrailing: {
        ClockText(attributes: context.attributes, state: context.state, stale: context.isStale, size: 15)
          .frame(maxWidth: 52)
      } minimal: {
        Image(systemName: resting(context.state, stale: context.isStale) ? "timer" : "dumbbell.fill")
          .foregroundStyle(Hybrid.accent)
          .accessibilityLabel(resting(context.state, stale: context.isStale) ? "Resting" : "Workout")
      }
      .widgetURL(flowURL)
      .keylineTint(Hybrid.accent)
    }
  }
}

@available(iOS 17.0, *)
private func resting(_ state: WorkoutActivityAttributes.ContentState, stale: Bool) -> Bool {
  // The app marks the activity stale when the rest ends, so the system redraws it without the rest.
  guard !stale, let ends = state.restEndsAt else { return false }
  return ends > Date()
}

@available(iOS 17.0, *)
private struct LockScreenView: View {
  let attributes: WorkoutActivityAttributes
  let state: WorkoutActivityAttributes.ContentState
  let stale: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(alignment: .firstTextBaseline) {
        Text(attributes.workoutName)
          .font(.system(size: 13, weight: .semibold)).foregroundStyle(Hybrid.muted).lineLimit(1)
        Spacer(minLength: 8)
        Text(attributes.startedAt, style: .timer)
          .font(.system(size: 13, weight: .medium)).monospacedDigit().foregroundStyle(Hybrid.muted)
          .multilineTextAlignment(.trailing)
          .frame(maxWidth: 80, alignment: .trailing)
          .accessibilityLabel(Text("Workout time ") + Text(attributes.startedAt, style: .timer))
      }

      HStack(alignment: .center, spacing: 12) {
        VStack(alignment: .leading, spacing: 2) {
          Text(state.exercise)
            .font(.system(size: 20, weight: .semibold)).foregroundStyle(Hybrid.ink).lineLimit(1).minimumScaleFactor(0.7)
          Text(resting(state, stale: stale) ? "\(state.setLabel) · resting" : state.setLabel)
            .font(.system(size: 15)).monospacedDigit().foregroundStyle(Hybrid.muted).lineLimit(1)
        }
        Spacer(minLength: 0)
        if resting(state, stale: stale), let start = state.restStartedAt, let end = state.restEndsAt, start < end {
          Text(timerInterval: start...end, countsDown: true)
            .font(.system(size: 34, weight: .bold)).monospacedDigit().foregroundStyle(Hybrid.accent)
            .multilineTextAlignment(.trailing)
            .frame(maxWidth: 104, alignment: .trailing)
            .accessibilityLabel(Text("Rest left ") + Text(timerInterval: start...end, countsDown: true))
        }
      }

      if resting(state, stale: stale), let start = state.restStartedAt, let end = state.restEndsAt, start < end {
        ProgressView(timerInterval: start...end, countsDown: true, label: { EmptyView() }, currentValueLabel: { EmptyView() })
          .tint(Hybrid.accent)
          .accessibilityHidden(true)
      }

      ActionRow(state: state, stale: stale, compact: false)
    }
    .padding(16)
  }
}

/// Rest countdown while resting, otherwise the workout clock.
@available(iOS 17.0, *)
private struct ClockText: View {
  let attributes: WorkoutActivityAttributes
  let state: WorkoutActivityAttributes.ContentState
  let stale: Bool
  let size: CGFloat

  var body: some View {
    if resting(state, stale: stale), let start = state.restStartedAt, let end = state.restEndsAt, start < end {
      Text(timerInterval: start...end, countsDown: true)
        .font(.system(size: size, weight: .bold)).monospacedDigit().foregroundStyle(Hybrid.accent)
        .multilineTextAlignment(.trailing)
    } else {
      Text(attributes.startedAt, style: .timer)
        .font(.system(size: size, weight: .semibold)).monospacedDigit().foregroundStyle(Hybrid.ink)
        .multilineTextAlignment(.trailing)
    }
  }
}

/// While the workout is open in the logger: "✓ Log <set>" when there is one to log, and Skip during a rest.
/// Otherwise what comes next.
@available(iOS 17.0, *)
private struct ActionRow: View {
  let state: WorkoutActivityAttributes.ContentState
  let stale: Bool
  let compact: Bool

  var body: some View {
    if state.canLog && (state.target != nil || resting(state, stale: stale)) {
      HStack(spacing: 8) {
        if let target = state.target {
          Button(intent: LogWorkoutSetIntent()) {
            Text("✓ Log \(target)")
              .font(.system(size: compact ? 15 : 17, weight: .semibold)).monospacedDigit()
              .lineLimit(1).minimumScaleFactor(0.7)
              .foregroundStyle(Hybrid.onAction)
              .frame(maxWidth: .infinity, minHeight: 44)
              .background(Hybrid.accent, in: Capsule())
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Log set, \(target)")
        }

        if resting(state, stale: stale) {
          Button(intent: SkipWorkoutRestIntent()) {
            Text("Skip rest")
              .lineLimit(1).minimumScaleFactor(0.8)
              .padding(.horizontal, 14)
              .font(.system(size: compact ? 15 : 17, weight: .semibold))
              .foregroundStyle(Hybrid.ink)
              .frame(minWidth: 72, maxWidth: state.target == nil ? .infinity : nil, minHeight: 44)
              .background(Hybrid.surfaceAlt, in: Capsule())
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Skip rest")
        }
      }
    } else if let next = state.next {
      Text(next)
        .font(.system(size: 15)).foregroundStyle(Hybrid.muted).lineLimit(1)
    }
  }
}
