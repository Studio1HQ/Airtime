import UIKit
internal import NitroModules

/// Wraps `UIApplication.beginBackgroundTask`, which gives the app a short extra window to finish
/// work after the user leaves it. iOS decides how long that window is.
final class HybridBackgroundWork: HybridBackgroundWorkSpec {
  func begin(name: String, onExpire: any Callback<(), Void>) throws -> Double {
    var identifier = UIBackgroundTaskIdentifier.invalid
    identifier = UIApplication.shared.beginBackgroundTask(withName: name) {
      onExpire.callAndForget(())
      UIApplication.shared.endBackgroundTask(identifier)
    }
    return Double(identifier.rawValue)
  }

  func end(id: Double) throws {
    let identifier = UIBackgroundTaskIdentifier(rawValue: Int(id))
    guard identifier != .invalid else { return }
    UIApplication.shared.endBackgroundTask(identifier)
  }
}
