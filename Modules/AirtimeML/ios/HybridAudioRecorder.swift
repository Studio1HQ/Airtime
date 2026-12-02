import AVFoundation
import Foundation
internal import NitroModules

enum AudioRecorderError: LocalizedError {
  case alreadyRecording
  case notRecording
  case converterUnavailable
  case sampleMissing

  var errorDescription: String? {
    switch self {
    case .alreadyRecording: return "Already recording"
    case .notRecording: return "Not recording"
    case .converterUnavailable: return "Could not convert microphone audio to 16 kHz"
    case .sampleMissing: return "The sample conversation is missing from the app bundle"
    }
  }
}

/// Records the microphone to a 16 kHz, mono, 16-bit WAV file: the format the diarizer and
/// transcriber read. Conversion happens in the input tap, off the main thread.
final class HybridAudioRecorder: HybridAudioRecorderSpec {
  static let sampleRate: Double = 16_000

  private let engine = AVAudioEngine()
  private let lock = NSLock()
  private var file: AVAudioFile?
  private var fileURL: URL?
  private var framesWritten: AVAudioFramePosition = 0
  private var currentLevel: Double = 0
  private var interruptionListener: (any Callback<(String, String), Void>)?
  private var observers: [NSObjectProtocol] = []
  private let outputFormat = AVAudioFormat(
    commonFormat: .pcmFormatInt16, sampleRate: HybridAudioRecorder.sampleRate, channels: 1, interleaved: true)!

  var isRecording: Bool { lock.withLock { file != nil } }
  var level: Double { lock.withLock { currentLevel } }

  func requestPermission() throws -> any Promise<Bool> {
    let promise = Promise_bool.pending()
    if #available(iOS 17.0, *) {
      AVAudioApplication.requestRecordPermission { granted in promise.resolve(result: granted) }
    } else {
      AVAudioSession.sharedInstance().requestRecordPermission { granted in promise.resolve(result: granted) }
    }
    return promise
  }

  func start() throws -> any Promise<Void> {
    Promise_void.async { [self] in
      guard isRecording == false else { throw AudioRecorderError.alreadyRecording }

      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.record, mode: .measurement)
      try session.setActive(true)

      let url = try Self.recordingsDirectory().appendingPathComponent("recording-\(Self.timestamp()).wav")
      let output = try AVAudioFile(
        forWriting: url, settings: outputFormat.settings, commonFormat: .pcmFormatInt16, interleaved: true)

      let input = engine.inputNode
      let inputFormat = input.outputFormat(forBus: 0)
      guard let converter = AVAudioConverter(from: inputFormat, to: outputFormat) else {
        throw AudioRecorderError.converterUnavailable
      }

      lock.withLock {
        file = output
        fileURL = url
        framesWritten = 0
        currentLevel = 0
      }

      input.installTap(onBus: 0, bufferSize: 4096, format: inputFormat) { [weak self] buffer, _ in
        self?.write(buffer, converter: converter)
      }
      do {
        engine.prepare()
        try engine.start()
      } catch {
        // Undo the setup so the next start() isn't refused as "already recording".
        input.removeTap(onBus: 0)
        lock.withLock {
          file = nil
          fileURL = nil
        }
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        try? FileManager.default.removeItem(at: url)
        throw error
      }
      observeSession()
    }
  }

  func stop() throws -> any Promise<Recording> {
    Promise___AirtimeML__Recording.async { [self] in
      stopObservingSession()
      engine.inputNode.removeTap(onBus: 0)
      engine.stop()
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)

      let (url, frames): (URL?, AVAudioFramePosition) = lock.withLock {
        let result = (fileURL, framesWritten)
        file = nil  // Closes the file.
        fileURL = nil
        currentLevel = 0
        return result
      }
      guard let url else { throw AudioRecorderError.notRecording }
      return Recording(path: url.path, durationSeconds: Double(frames) / Self.sampleRate)
    }
  }

  func importSample() throws -> any Promise<Recording> {
    Promise___AirtimeML__Recording.async {
      guard let sample = Bundle.main.url(forResource: "sample-conversation", withExtension: "wav") else {
        throw AudioRecorderError.sampleMissing
      }
      let destination = try Self.recordingsDirectory().appendingPathComponent("sample-\(Self.timestamp()).wav")
      try FileManager.default.copyItem(at: sample, to: destination)
      let audio = try AVAudioFile(forReading: destination)
      return Recording(path: destination.path, durationSeconds: Double(audio.length) / audio.fileFormat.sampleRate)
    }
  }

  func setInterruptionListener(listener: any Callback<(String, String), Void>) throws {
    lock.withLock { interruptionListener = listener }
  }

  // MARK: - Interruptions

  /// Recording keeps going in the background (the app declares the `audio` background mode).
  /// A call, Siri or another app can still take the microphone. Those interruptions are reported
  /// to JavaScript, which sends them to Measure.
  private func observeSession() {
    let center = NotificationCenter.default
    let session = AVAudioSession.sharedInstance()
    stopObservingSession()
    observers = [
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: nil) { [weak self] note in
        self?.handleInterruption(note)
      },
      center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: session, queue: nil) { [weak self] _ in
        self?.report("resume_failed", "media_services_reset")
      },
    ]
  }

  private func stopObservingSession() {
    observers.forEach(NotificationCenter.default.removeObserver)
    observers = []
  }

  private func handleInterruption(_ note: Notification) {
    guard
      let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
      let type = AVAudioSession.InterruptionType(rawValue: raw)
    else { return }

    switch type {
    case .began:
      report("began", "")
    case .ended:
      let optionsRaw = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
      guard AVAudioSession.InterruptionOptions(rawValue: optionsRaw).contains(.shouldResume) else {
        report("ended", "not_resumable")
        return
      }
      do {
        try AVAudioSession.sharedInstance().setActive(true)
        try engine.start()
        report("resumed", "")
      } catch {
        report("resume_failed", error.localizedDescription)
      }
    @unknown default:
      break
    }
  }

  private func report(_ event: String, _ detail: String) {
    let listener = lock.withLock { interruptionListener }
    listener?.callAndForget(event, detail)
  }

  // MARK: - Tap

  private func write(_ buffer: AVAudioPCMBuffer, converter: AVAudioConverter) {
    let ratio = outputFormat.sampleRate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 1
    guard let converted = AVAudioPCMBuffer(pcmFormat: outputFormat, frameCapacity: capacity) else { return }

    var supplied = false
    var error: NSError?
    converter.convert(to: converted, error: &error) { _, status in
      if supplied {
        status.pointee = .noDataNow
        return nil
      }
      supplied = true
      status.pointee = .haveData
      return buffer
    }
    guard error == nil, converted.frameLength > 0 else { return }

    let level = Self.rmsLevel(converted)
    lock.withLock {
      guard let file else { return }
      do {
        try file.write(from: converted)
        framesWritten += AVAudioFramePosition(converted.frameLength)
        currentLevel = level
      } catch {
        NSLog("[Airtime] Could not write audio: \(error)")
      }
    }
  }

  private static func rmsLevel(_ buffer: AVAudioPCMBuffer) -> Double {
    guard let samples = buffer.int16ChannelData?[0], buffer.frameLength > 0 else { return 0 }
    var sum: Double = 0
    for index in 0..<Int(buffer.frameLength) {
      let value = Double(samples[index]) / Double(Int16.max)
      sum += value * value
    }
    let rms = (sum / Double(buffer.frameLength)).squareRoot()
    // Speech RMS sits around 0.02 to 0.2; scale it up so the meter moves visibly.
    return min(rms * 5, 1)
  }

  static func recordingsDirectory() throws -> URL {
    let documents = try FileManager.default.url(
      for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let directory = documents.appendingPathComponent("Recordings", isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
  }

  private static func timestamp() -> String {
    String(Int(Date().timeIntervalSince1970 * 1000))
  }
}
