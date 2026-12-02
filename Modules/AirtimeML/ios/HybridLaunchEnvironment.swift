import Foundation
internal import NitroModules

final class HybridLaunchEnvironment: HybridLaunchEnvironmentSpec {
  func value(name: String) throws -> String? {
    ProcessInfo.processInfo.environment[name]
  }
}
