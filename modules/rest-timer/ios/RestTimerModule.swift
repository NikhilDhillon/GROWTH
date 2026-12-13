import ExpoModulesCore
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

/// What JS sends for the workout Live Activity. Times are epoch milliseconds.
struct WorkoutActivityRecord: Record {
  @Field var workoutName: String = ""
  @Field var startedAt: Double = 0
  @Field var exercise: String = ""
  @Field var setLabel: String = ""
  @Field var target: String? = nil
  @Field var next: String? = nil
  @Field var restStartedAt: Double? = nil
  @Field var restEndsAt: Double? = nil
  @Field var canLog: Bool = false
}

/// Names shared with WorkoutActivityIntents.swift, which runs the Lock Screen buttons inside the app.
enum WorkoutActivityNotification {
  static let action = Notification.Name("app.growthstrength.workoutActivity.action")
  static let handled = Notification.Name("app.growthstrength.workoutActivity.handled")
}

/// On the iPhone, RestTimer drives the workout Live Activity (Lock Screen and Dynamic Island) and hands
/// its Log set / Skip rest buttons to JS. Android's rest notification is the same module's Android side.
public class RestTimerModule: Module {
  private var actionObserver: NSObjectProtocol?
  /// Activity changes run one after another, so a quick update never races the request that starts it.
  private var queue: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("RestTimer")

    Events("onWorkoutAction")

    OnCreate {
      self.actionObserver = NotificationCenter.default.addObserver(forName: WorkoutActivityNotification.action, object: nil, queue: .main) { [weak self] note in
        guard let action = note.userInfo?["action"] as? String, let id = note.userInfo?["id"] as? String else { return }
        self?.sendEvent("onWorkoutAction", ["action": action, "id": id])
      }
      // A fresh start has no flow screen to take Log / Skip taps yet: hide the buttons until it opens.
      #if canImport(ActivityKit)
      if #available(iOS 17.0, *) { self.enqueue { await WorkoutActivityController.disableButtons() } }
      #endif
    }

    OnDestroy {
      if let observer = self.actionObserver { NotificationCenter.default.removeObserver(observer) }
    }

    Function("isWorkoutActivityAvailable") { () -> Bool in
      #if canImport(ActivityKit)
      if #available(iOS 17.0, *) { return ActivityAuthorizationInfo().areActivitiesEnabled }
      #endif
      return false
    }

    Function("updateWorkoutActivity") { (record: WorkoutActivityRecord) in
      #if canImport(ActivityKit)
      if #available(iOS 17.0, *) { self.enqueue { await WorkoutActivityController.update(record) } }
      #endif
    }

    Function("endWorkoutActivity") {
      #if canImport(ActivityKit)
      if #available(iOS 17.0, *) { self.enqueue { await WorkoutActivityController.endAll() } }
      #endif
    }

    /// JS has handled a Lock Screen button: the button's intent can finish once the activity shows the result.
    Function("acknowledgeWorkoutAction") { (id: String) in
      self.enqueue {
        await MainActor.run { NotificationCenter.default.post(name: WorkoutActivityNotification.handled, object: nil, userInfo: ["id": id]) }
      }
    }
  }

  private func enqueue(_ work: @escaping () async -> Void) {
    let previous = queue
    queue = Task {
      await previous?.value
      await work()
    }
  }
}

#if canImport(ActivityKit)
@available(iOS 17.0, *)
enum WorkoutActivityController {
  static func update(_ record: WorkoutActivityRecord) async {
    let startedAt = Date(timeIntervalSince1970: record.startedAt / 1000)
    let state = WorkoutActivityAttributes.ContentState(
      exercise: record.exercise,
      setLabel: record.setLabel,
      target: record.target,
      next: record.next,
      restStartedAt: record.restStartedAt.map { Date(timeIntervalSince1970: $0 / 1000) },
      restEndsAt: record.restEndsAt.map { Date(timeIntervalSince1970: $0 / 1000) },
      canLog: record.canLog
    )
    // When the rest runs out the system redraws the activity, which then drops the countdown and SKIP
    // even if the app is asleep.
    let restEnds = state.restEndsAt.flatMap { $0 > Date() ? $0 : nil }
    let content = ActivityContent(state: state, staleDate: restEnds)
    let activities = Activity<WorkoutActivityAttributes>.activities
    let current = activities.first { $0.attributes.startedAt == startedAt && $0.activityState == .active }
    // Only one workout runs at a time: anything else is left over from an earlier one.
    for activity in activities where activity.id != current?.id {
      await activity.end(nil, dismissalPolicy: .immediate)
    }
    if let current {
      await current.update(content)
      return
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    do {
      _ = try Activity.request(
        attributes: WorkoutActivityAttributes(workoutName: record.workoutName, startedAt: startedAt),
        content: content,
        pushType: nil
      )
    } catch {
      // A Live Activity can only start while the app is in front; the next update tries again.
    }
  }

  static func disableButtons() async {
    for activity in Activity<WorkoutActivityAttributes>.activities where activity.content.state.canLog {
      var state = activity.content.state
      state.canLog = false
      await activity.update(ActivityContent(state: state, staleDate: activity.content.staleDate))
    }
  }

  static func endAll() async {
    for activity in Activity<WorkoutActivityAttributes>.activities {
      await activity.end(nil, dismissalPolicy: .immediate)
    }
  }
}
#endif
