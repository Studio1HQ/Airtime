import Foundation
internal import Measure
internal import NitroModules

/// JavaScript-facing bridge to the Measure iOS SDK. Every call is a no-op until
/// `MeasureBootstrap.start()` has run with valid credentials.
final class HybridMeasureBridge: HybridMeasureBridgeSpec {
  /// Measure truncates log bodies at 1000 characters.
  private static let maxLogLength = 1000

  var isEnabled: Bool { MeasureBootstrap.isStarted }

  func trackEvent(name: String, attributesJson: String) throws {
    guard isEnabled else { return }
    Measure.trackEvent(name: name, attributes: MeasureAttributes.parse(attributesJson))
  }

  func trackScreenView(name: String, attributesJson: String) throws {
    guard isEnabled else { return }
    let attributes = MeasureAttributes.parse(attributesJson)
    Measure.trackScreenView(name, attributes: attributes.isEmpty ? nil : attributes)
  }

  func trackError(name: String, message: String, stack: String, attributesJson: String) throws {
    guard isEnabled else { return }
    // The JS error name goes in the domain and message, so it shows on each error in Measure.
    let error = NSError(
      domain: "JavaScript.\(name)",
      code: 0,
      userInfo: [NSLocalizedDescriptionKey: "\(name): \(message)"]
    )
    var attributes = MeasureAttributes.parse(attributesJson)
    attributes["js_error_name"] = .string(MeasureAttributes.truncate(name))
    if let topFrame = stack.split(separator: "\n").first {
      attributes["js_top_frame"] = .string(MeasureAttributes.truncate(String(topFrame)))
    }
    // `as Error` selects the Swift overload that takes typed attribute values.
    Measure.trackError(error as Error, attributes: attributes)
    // Attribute values stop at 256 characters, so the full stack goes into an error log
    // that sits next to the error in the session timeline.
    if stack.isEmpty == false {
      Measure.logError(
        MeasureAttributes.truncate("\(name): \(message)\n\(stack)", to: Self.maxLogLength),
        attributes: ["js_error_name": .string(MeasureAttributes.truncate(name))]
      )
    }
  }

  func logInfo(message: String, attributesJson: String) throws {
    guard isEnabled else { return }
    Measure.logInfo(message, attributes: MeasureAttributes.parse(attributesJson))
  }

  func logWarning(message: String, attributesJson: String) throws {
    guard isEnabled else { return }
    Measure.logWarning(message, attributes: MeasureAttributes.parse(attributesJson))
  }

  func logError(message: String, attributesJson: String) throws {
    guard isEnabled else { return }
    Measure.logError(message, attributes: MeasureAttributes.parse(attributesJson))
  }

  func startSpan(name: String) throws -> (any HybridMeasureSpanSpec) {
    HybridMeasureSpan(span: isEnabled ? Measure.startSpan(name: name) : nil)
  }

  func startChildSpan(name: String, parent: (any HybridMeasureSpanSpec)) throws -> (any HybridMeasureSpanSpec) {
    guard isEnabled else { return HybridMeasureSpan(span: nil) }
    let child = Measure.startSpan(name: name)
    if let parentSpan = (parent as? HybridMeasureSpan)?.span {
      _ = child.setParent(parentSpan)
    }
    return HybridMeasureSpan(span: child)
  }

  func setUserId(userId: String) throws {
    guard isEnabled else { return }
    Measure.setUserId(userId)
  }

  func getSessionId() throws -> String? {
    isEnabled ? Measure.getSessionId() : nil
  }

  func getCurrentTime() throws -> Double {
    isEnabled ? Double(Measure.getCurrentTime()) : Date().timeIntervalSince1970 * 1000
  }

  func crashForTesting() throws {
    // Measure's iOS guide verifies setup with fatalError. The report uploads on the next launch.
    fatalError("Test crash from Airtime settings")
  }
}
