import AppIntents
import Foundation

// The workout Live Activity's buttons. This file is compiled into both the app and the widget extension:
// the widget shows the buttons, and because these are LiveActivityIntents iOS runs perform() inside the
// app, where the RestTimer module passes the tap to JS. That logs the set exactly like LOG SET in flow.

@available(iOS 17.0, *)
struct LogWorkoutSetIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Log set"
  static var description = IntentDescription("Logs the set shown on the Lock Screen.")
  static var isDiscoverable = false

  init() {}

  func perform() async throws -> some IntentResult {
    await WorkoutActivityRelay.send("logSet")
    return .result()
  }
}

@available(iOS 17.0, *)
struct SkipWorkoutRestIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Skip rest"
  static var description = IntentDescription("Ends the rest shown on the Lock Screen.")
  static var isDiscoverable = false

  init() {}

  func perform() async throws -> some IntentResult {
    await WorkoutActivityRelay.send("skipRest")
    return .result()
  }
}

/// Hands a button tap to the RestTimer module and waits until JS has handled it (or 5 seconds pass),
/// so the app stays awake long enough to save the set and update the Live Activity.
enum WorkoutActivityRelay {
  static let actionName = Notification.Name("app.growthstrength.workoutActivity.action")
  static let handledName = Notification.Name("app.growthstrength.workoutActivity.handled")

  static func send(_ action: String) async {
    let id = UUID().uuidString
    let once = ResumeOnce()
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      once.continuation = continuation
      DispatchQueue.main.async {
        once.observer = NotificationCenter.default.addObserver(forName: handledName, object: nil, queue: .main) { note in
          if (note.userInfo?["id"] as? String) == id { once.resume() }
        }
        NotificationCenter.default.post(name: actionName, object: nil, userInfo: ["action": action, "id": id])
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { once.resume() }
      }
    }
  }
}

/// Resumes the wait exactly once, whichever comes first: JS's answer or the timeout. Used on the main queue only.
private final class ResumeOnce {
  var continuation: CheckedContinuation<Void, Never>?
  var observer: NSObjectProtocol?

  func resume() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
    continuation?.resume()
    continuation = nil
  }
}
