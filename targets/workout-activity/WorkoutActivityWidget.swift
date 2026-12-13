import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// The workout Live Activity: the Lock Screen banner and the Dynamic Island while a workout runs.
// Its data (WorkoutActivityAttributes) comes from modules/rest-timer/ios/Shared, its buttons from
// WorkoutActivityIntents.swift. The look follows the app's iPhone design: near-black, orange for actions,
// Avenir Next Condensed for short labels and numbers.

@main
struct GrowthWidgets: WidgetBundle {
  var body: some Widget {
    if #available(iOS 17.0, *) {
      WorkoutLiveActivity()
    }
  }
}

private enum Iron {
  static let background = Color(red: 11 / 255, green: 11 / 255, blue: 12 / 255)
  static let action = Color(red: 1, green: 91 / 255, blue: 20 / 255)
  static let onAction = Color(red: 11 / 255, green: 11 / 255, blue: 12 / 255)
  static let ink = Color(red: 245 / 255, green: 245 / 255, blue: 245 / 255)
  static let muted = Color(red: 160 / 255, green: 160 / 255, blue: 166 / 255)
  static let rule = Color(red: 44 / 255, green: 44 / 255, blue: 48 / 255)

  static func heavy(_ size: CGFloat) -> Font { .custom("AvenirNextCondensed-Heavy", size: size) }
  static func label(_ size: CGFloat) -> Font { .custom("AvenirNextCondensed-DemiBold", size: size) }
}

private let flowURL = URL(string: "growth://record/flow")

@available(iOS 17.0, *)
struct WorkoutLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
      LockScreenView(attributes: context.attributes, state: context.state, stale: context.isStale)
        .activityBackgroundTint(Iron.background)
        .activitySystemActionForegroundColor(Iron.ink)
        .widgetURL(flowURL)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Image(systemName: "dumbbell.fill")
            .font(.system(size: 18, weight: .bold))
            .foregroundStyle(Iron.action)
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
              Text(context.state.exercise.uppercased())
                .font(Iron.heavy(20)).foregroundStyle(Iron.ink).lineLimit(1).minimumScaleFactor(0.6)
              Spacer(minLength: 4)
              Text(context.state.setLabel)
                .font(Iron.label(13)).tracking(0.8).foregroundStyle(Iron.muted).lineLimit(1)
            }
            ActionRow(state: context.state, stale: context.isStale, compact: true)
          }
          .padding(.horizontal, 4)
        }
      } compactLeading: {
        Image(systemName: "dumbbell.fill")
          .foregroundStyle(Iron.action)
          .accessibilityLabel("Workout")
      } compactTrailing: {
        ClockText(attributes: context.attributes, state: context.state, stale: context.isStale, size: 15)
          .frame(maxWidth: 52)
      } minimal: {
        Image(systemName: resting(context.state, stale: context.isStale) ? "timer" : "dumbbell.fill")
          .foregroundStyle(Iron.action)
          .accessibilityLabel(resting(context.state, stale: context.isStale) ? "Resting" : "Workout")
      }
      .widgetURL(flowURL)
      .keylineTint(Iron.action)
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
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .firstTextBaseline) {
        Text(attributes.workoutName.uppercased())
          .font(Iron.label(13)).tracking(1).foregroundStyle(Iron.muted).lineLimit(1)
        Spacer(minLength: 8)
        Text(attributes.startedAt, style: .timer)
          .font(Iron.label(13)).monospacedDigit().foregroundStyle(Iron.muted)
          .multilineTextAlignment(.trailing)
          .frame(maxWidth: 80, alignment: .trailing)
          .accessibilityLabel(Text("Workout time ") + Text(attributes.startedAt, style: .timer))
      }

      HStack(alignment: .center, spacing: 12) {
        VStack(alignment: .leading, spacing: 2) {
          Text(state.exercise.uppercased())
            .font(Iron.heavy(24)).foregroundStyle(Iron.ink).lineLimit(1).minimumScaleFactor(0.6)
          Text(state.setLabel)
            .font(Iron.label(14)).tracking(1).foregroundStyle(Iron.muted).lineLimit(1)
        }
        Spacer(minLength: 0)
        if resting(state, stale: stale), let start = state.restStartedAt, let end = state.restEndsAt, start < end {
          VStack(alignment: .trailing, spacing: 0) {
            Text("REST").font(Iron.label(12)).tracking(1.2).foregroundStyle(Iron.muted)
            Text(timerInterval: start...end, countsDown: true)
              .font(Iron.heavy(34)).monospacedDigit().foregroundStyle(Iron.action)
              .multilineTextAlignment(.trailing)
              .frame(maxWidth: 96, alignment: .trailing)
          }
          .accessibilityElement(children: .combine)
          .accessibilityLabel(Text("Rest left ") + Text(timerInterval: start...end, countsDown: true))
        }
      }

      if resting(state, stale: stale), let start = state.restStartedAt, let end = state.restEndsAt, start < end {
        ProgressView(timerInterval: start...end, countsDown: true, label: { EmptyView() }, currentValueLabel: { EmptyView() })
          .tint(Iron.action)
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
        .font(Iron.heavy(size)).monospacedDigit().foregroundStyle(Iron.action)
        .multilineTextAlignment(.trailing)
    } else {
      Text(attributes.startedAt, style: .timer)
        .font(Iron.heavy(size)).monospacedDigit().foregroundStyle(Iron.ink)
        .multilineTextAlignment(.trailing)
    }
  }
}

/// While the workout is open in flow: LOG <set> when there is one to log, and SKIP during a rest.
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
            Text("LOG \(target.uppercased())")
              .font(Iron.heavy(compact ? 16 : 18)).tracking(1)
              .lineLimit(1).minimumScaleFactor(0.7)
              .foregroundStyle(Iron.onAction)
              .frame(maxWidth: .infinity, minHeight: 44)
              .background(Iron.action, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Log set, \(target)")
        }

        if resting(state, stale: stale) {
          Button(intent: SkipWorkoutRestIntent()) {
            Text(state.target == nil ? "SKIP REST" : "SKIP")
              .font(Iron.heavy(compact ? 16 : 18)).tracking(1)
              .foregroundStyle(Iron.ink)
              .frame(minWidth: 72, maxWidth: state.target == nil ? .infinity : nil, minHeight: 44)
              .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Iron.rule, lineWidth: 1))
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Skip rest")
        }
      }
    } else if let next = state.next {
      Text(next)
        .font(.system(size: 14)).foregroundStyle(Iron.muted).lineLimit(1)
    }
  }
}
