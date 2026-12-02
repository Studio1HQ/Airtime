import Foundation
internal import Measure

/// Starts the Measure SDK from the app delegate, before JavaScript runs, so early crashes
/// and launch time are captured.
///
/// Credentials come from `MeasureConfig.plist` in the app bundle (keys `ApiKey` and `ApiUrl`).
/// The file is gitignored; copy `ios/MeasureConfig.example.plist` to `ios/NitroUI/MeasureConfig.plist`.
/// Without it the app runs normally and every bridge call is a no-op.
public enum MeasureBootstrap {
  public private(set) static var isStarted = false

  public static func start() {
    guard isStarted == false else { return }
    guard
      let url = Bundle.main.url(forResource: "MeasureConfig", withExtension: "plist"),
      let values = NSDictionary(contentsOf: url) as? [String: Any],
      let apiKey = values["ApiKey"] as? String, apiKey.isEmpty == false,
      let apiUrl = values["ApiUrl"] as? String, apiUrl.isEmpty == false
    else {
      NSLog("[Airtime] MeasureConfig.plist missing or incomplete. Measure is off.")
      return
    }
    let clientInfo = ClientInfo(apiKey: apiKey, apiUrl: apiUrl)
    #if DEBUG
      let config = BaseMeasureConfig(enableLogging: true)
    #else
      let config = BaseMeasureConfig()
    #endif
    Measure.initialize(with: clientInfo, config: config)
    isStarted = true
  }
}
