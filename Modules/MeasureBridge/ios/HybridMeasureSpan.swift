import Foundation
internal import Measure
internal import NitroModules

/// Wraps a Measure `Span`. Instances are created by `HybridMeasureBridge`.
final class HybridMeasureSpan: HybridMeasureSpanSpec {
  let span: Span?

  init(span: Span?) {
    self.span = span
    try! super.init()
  }

  var spanId: String { span?.spanId ?? "" }
  var traceId: String { span?.traceId ?? "" }

  func setStringAttribute(key: String, value: String) throws {
    _ = span?.setAttribute(key, value: MeasureAttributes.truncate(value))
  }

  func setNumberAttribute(key: String, value: Double) throws {
    if value.rounded() == value, abs(value) < Double(Int.max) {
      _ = span?.setAttribute(key, value: Int(value))
    } else {
      _ = span?.setAttribute(key, value: value)
    }
  }

  func setBooleanAttribute(key: String, value: Bool) throws {
    _ = span?.setAttribute(key, value: value)
  }

  func setCheckpoint(name: String) throws {
    _ = span?.setCheckpoint(name)
  }

  func end(ok: Bool) throws {
    _ = span?.setStatus(ok ? .ok : .error).end()
  }
}
