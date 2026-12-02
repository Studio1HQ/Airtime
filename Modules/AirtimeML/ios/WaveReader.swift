import AVFoundation
import Foundation

enum WaveReaderError: LocalizedError {
  case unsupportedFormat(String)
  case readFailed(String)

  var errorDescription: String? {
    switch self {
    case let .unsupportedFormat(detail): return "Unsupported audio: \(detail)"
    case let .readFailed(path): return "Could not read audio at \(path)"
    }
  }
}

/// Reads a recording as 16 kHz mono float samples in [-1, 1], the input sherpa-onnx expects.
/// Keeps the last file in memory, since diarization and transcription read the same recording.
final class WaveReader {
  static let sampleRate: Double = 16_000

  private let lock = NSLock()
  private var cachedPath: String?
  private var cachedSamples: [Float] = []

  func samples(at path: String) throws -> [Float] {
    if let cached = lock.withLock({ cachedPath == path ? cachedSamples : nil }) { return cached }

    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path), commonFormat: .pcmFormatFloat32, interleaved: false)
    let format = file.processingFormat
    guard format.sampleRate == Self.sampleRate else {
      throw WaveReaderError.unsupportedFormat("\(Int(format.sampleRate)) Hz, expected 16000 Hz")
    }
    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(file.length)) else {
      throw WaveReaderError.readFailed(path)
    }
    try file.read(into: buffer)
    guard let channel = buffer.floatChannelData?[0] else { throw WaveReaderError.readFailed(path) }
    let samples = Array(UnsafeBufferPointer(start: channel, count: Int(buffer.frameLength)))

    lock.withLock {
      cachedPath = path
      cachedSamples = samples
    }
    return samples
  }

  func slice(at path: String, start: Double, end: Double) throws -> [Float] {
    let all = try samples(at: path)
    let from = max(0, min(all.count, Int(start * Self.sampleRate)))
    let to = max(from, min(all.count, Int(end * Self.sampleRate)))
    return Array(all[from..<to])
  }

  func clear() {
    lock.withLock {
      cachedPath = nil
      cachedSamples = []
    }
  }
}
