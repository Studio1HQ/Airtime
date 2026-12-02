import MeasureBridge
import NitroUIApp
import NitroUIDev
import NitroUIRuntime
import UIKit

@main
final class AppDelegate: NitroUIAppDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    // Start Measure first so crashes during startup and the launch time are captured.
    MeasureBootstrap.start()
    nitroUIRegisterAppModules()
    registerDevLoader()
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}
