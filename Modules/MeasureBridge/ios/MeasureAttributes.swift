import Foundation
internal import Measure

/// Converts the bridge's JSON attribute objects into Measure attribute values.
/// Measure limits: keys use letters, numbers, `-` and `_` (256 characters max),
/// string values are capped at 256 characters.
enum MeasureAttributes {
  static let maxStringLength = 256

  static func parse(_ json: String) -> [String: AttributeValue] {
    guard
      json.isEmpty == false,
      let data = json.data(using: .utf8),
      let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else { return [:] }

    var attributes: [String: AttributeValue] = [:]
    for (key, raw) in object {
      if let value = attributeValue(raw) {
        attributes[key] = value
      }
    }
    return attributes
  }

  static func attributeValue(_ raw: Any) -> AttributeValue? {
    if let number = raw as? NSNumber {
      if CFGetTypeID(number) == CFBooleanGetTypeID() {
        return .boolean(number.boolValue)
      }
      let double = number.doubleValue
      if double.rounded() == double, abs(double) < Double(Int64.max) {
        return .long(Int64(double))
      }
      return .double(double)
    }
    if let string = raw as? String {
      return .string(truncate(string))
    }
    return nil
  }

  static func truncate(_ value: String, to limit: Int = maxStringLength) -> String {
    value.count > limit ? String(value.prefix(limit)) : value
  }
}
