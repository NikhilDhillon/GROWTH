import Foundation
#if canImport(ActivityKit)
import ActivityKit

/// The workout Live Activity's data. This file is compiled into the app (the RestTimer module) and into
/// the WorkoutActivity widget extension: both sides must agree on it, so change it in one place only.
@available(iOS 16.1, *)
struct WorkoutActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    /// "Barbell Bench Press"
    var exercise: String
    /// "SET 2 OF 3"
    var setLabel: String
    /// The set the Log button records, e.g. "210 lb × 6". Nil when there is nothing to log.
    var target: String?
    /// "Next: Incline Dumbbell Press", shown when there is nothing to log.
    var next: String?
    var restStartedAt: Date?
    var restEndsAt: Date?
    /// Whether the app is ready to log from the Lock Screen (the workout is open in flow).
    var canLog: Bool
  }

  /// "Chest / Triceps"
  var workoutName: String
  var startedAt: Date
}
#endif
