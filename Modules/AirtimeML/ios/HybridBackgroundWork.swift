import UIKit
internal import NitroModules

/// Wraps `UIApplication.beginBackgroundTask`, which gives the app a short extra window to finish
/// work after the user leaves it. iOS decides how long that window is.
final class HybridBackgroundWork: HybridBackgroundWorkSpec {
  // Tasks that are still open. The expiry handler and end(id:) can both fire; only the first ends the task.
  private var open = Set<Int>()
  private let lock = NSLock()

  func begin(name: String, onExpire: any Callback<(), Void>) throws -> Double {
    var identifier = UIBackgroundTaskIdentifier.invalid
    identifier = UIApplication.shared.beginBackgroundTask(withName: name) { [weak self] in
      onExpire.callAndForget(())
      self?.finish(identifier)
    }
    if identifier != .invalid { lock.withLock { _ = open.insert(identifier.rawValue) } }
    return Double(identifier.rawValue)
  }

  func end(id: Double) throws {
    finish(UIBackgroundTaskIdentifier(rawValue: Int(id)))
  }

  private func finish(_ identifier: UIBackgroundTaskIdentifier) {
    guard identifier != .invalid, lock.withLock({ open.remove(identifier.rawValue) != nil }) else { return }
    UIApplication.shared.endBackgroundTask(identifier)
  }
}
