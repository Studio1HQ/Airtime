import Foundation
internal import NitroModules
internal import SherpaOnnxC

enum SpeechEngineError: LocalizedError {
  case diarizerNotLoaded
  case transcriberNotLoaded
  case createFailed(String)
  case sampleRateMismatch(Int32)

  var errorDescription: String? {
    switch self {
    case .diarizerNotLoaded: return "The diarizer is not loaded"
    case .transcriberNotLoaded: return "The transcriber is not loaded"
    case let .createFailed(what): return "sherpa-onnx could not create the \(what). Check the model files."
    case let .sampleRateMismatch(rate): return "The diarizer expects \(rate) Hz audio"
    }
  }
}

/// Speaker diarization (pyannote segmentation 3.0 + WeSpeaker embeddings + fast clustering) and
/// English speech-to-text (NeMo Citrinet CTC), through sherpa-onnx's C API.
///
/// Async work runs on one serial background queue. `diarizeBlocking` runs on the caller's thread;
/// called from NitroUI JavaScript, that is the main thread.
final class HybridSpeechEngine: HybridSpeechEngineSpec {
  /// Cosine-distance threshold used when the number of speakers is unknown.
  private static let clusteringThreshold: Float = 0.5
  private static let threads: Int32 = Int32(max(1, min(4, ProcessInfo.processInfo.activeProcessorCount - 2)))

  private let queue = DispatchQueue(label: "airtime.speech", qos: .userInitiated)
  private let lock = NSLock()
  private let audio = WaveReader()

  private var diarizer: OpaquePointer?
  private var diarizerConfig = SherpaOnnxOfflineSpeakerDiarizationConfig()
  private var diarizerStrings = CStrings()

  private var recognizer: OpaquePointer?
  private var recognizerStrings = CStrings()

  // Set while an unload is queued, so JS never sees a model as loaded right before it's freed.
  private var diarizerUnloadPending = false
  private var transcriberUnloadPending = false

  var isDiarizerLoaded: Bool { lock.withLock { diarizer != nil && !diarizerUnloadPending } }
  var isTranscriberLoaded: Bool { lock.withLock { recognizer != nil && !transcriberUnloadPending } }

  deinit {
    freeDiarizer()
    freeTranscriber()
  }

  // MARK: - Diarization

  func loadDiarizer(segmentationModelPath: String, embeddingModelPath: String) throws -> any Promise<Void> {
    let promise = Promise_void.pending()
    queue.async { [self] in
      do {
        try createDiarizer(segmentation: segmentationModelPath, embedding: embeddingModelPath)
        promise.resolve()
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  func diarize(
    recordingPath: String,
    speakerCount: Double,
    onProgress: any Callback<(Double), Void>
  ) throws -> any Promise<[SpeechSegment]> {
    let promise = Promise___AirtimeML__SwiftContainer_swift__Array___AirtimeML__SpeechSegment_.pending()
    queue.async { [self] in
      do {
        let segments = try runDiarization(path: recordingPath, speakerCount: Int32(speakerCount)) { fraction in
          onProgress.callAndForget(fraction)
        }
        promise.resolve(result: segments)
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  func diarizeBlocking(recordingPath: String, speakerCount: Double) throws -> [SpeechSegment] {
    try runDiarization(path: recordingPath, speakerCount: Int32(speakerCount), progress: nil)
  }

  /// Frees the diarizer after any queued work finishes, so a run in progress never sees a freed handle.
  func unloadDiarizer() throws {
    lock.withLock { diarizerUnloadPending = true }
    queue.async { [self] in freeDiarizer() }
  }

  private func freeDiarizer() {
    lock.withLock {
      if let diarizer { SherpaOnnxDestroyOfflineSpeakerDiarization(diarizer) }
      diarizer = nil
      diarizerStrings.free()
      diarizerUnloadPending = false
    }
  }

  private func createDiarizer(segmentation: String, embedding: String) throws {
    freeDiarizer()
    var strings = CStrings()
    var config = SherpaOnnxOfflineSpeakerDiarizationConfig()
    config.segmentation.pyannote.model = strings.add(segmentation)
    config.segmentation.num_threads = Self.threads
    config.segmentation.provider = strings.add("cpu")
    config.embedding.model = strings.add(embedding)
    config.embedding.num_threads = Self.threads
    config.embedding.provider = strings.add("cpu")
    config.clustering.num_clusters = -1
    config.clustering.threshold = Self.clusteringThreshold
    config.min_duration_on = 0.3
    config.min_duration_off = 0.5

    guard let created = SherpaOnnxCreateOfflineSpeakerDiarization(&config) else {
      strings.free()
      throw SpeechEngineError.createFailed("diarizer")
    }
    let rate = SherpaOnnxOfflineSpeakerDiarizationGetSampleRate(created)
    guard rate == Int32(WaveReader.sampleRate) else {
      SherpaOnnxDestroyOfflineSpeakerDiarization(created)
      strings.free()
      throw SpeechEngineError.sampleRateMismatch(rate)
    }
    lock.withLock {
      diarizer = created
      diarizerConfig = config
      diarizerStrings = strings
    }
  }

  private func runDiarization(
    path: String,
    speakerCount: Int32,
    progress: ((Double) -> Void)?
  ) throws -> [SpeechSegment] {
    guard let diarizer = lock.withLock({ diarizer }) else { throw SpeechEngineError.diarizerNotLoaded }

    var config = lock.withLock { diarizerConfig }
    config.clustering.num_clusters = speakerCount > 0 ? speakerCount : -1
    SherpaOnnxOfflineSpeakerDiarizationSetConfig(diarizer, &config)

    let samples = try audio.samples(at: path)
    let result: OpaquePointer? = samples.withUnsafeBufferPointer { buffer in
      guard let progress else {
        return SherpaOnnxOfflineSpeakerDiarizationProcess(diarizer, buffer.baseAddress, Int32(buffer.count))
      }
      let box = Unmanaged.passRetained(ProgressBox(progress))
      defer { box.release() }
      return SherpaOnnxOfflineSpeakerDiarizationProcessWithCallback(
        diarizer, buffer.baseAddress, Int32(buffer.count),
        { done, total, arg in
          guard let arg, total > 0 else { return 0 }
          Unmanaged<ProgressBox>.fromOpaque(arg).takeUnretainedValue().report(Double(done) / Double(total))
          return 0
        },
        box.toOpaque()
      )
    }
    guard let result else { return [] }
    defer { SherpaOnnxOfflineSpeakerDiarizationDestroyResult(result) }

    let count = Int(SherpaOnnxOfflineSpeakerDiarizationResultGetNumSegments(result))
    guard count > 0, let sorted = SherpaOnnxOfflineSpeakerDiarizationResultSortByStartTime(result) else { return [] }
    defer { SherpaOnnxOfflineSpeakerDiarizationDestroySegment(sorted) }

    return (0..<count).map { index in
      let segment = sorted[index]
      return SpeechSegment(start: Double(segment.start), end: Double(segment.end), speaker: Double(segment.speaker))
    }
  }

  // MARK: - Transcription

  func loadTranscriber(modelPath: String, tokensPath: String) throws -> any Promise<Void> {
    let promise = Promise_void.pending()
    queue.async { [self] in
      do {
        freeTranscriber()
        var strings = CStrings()
        var config = SherpaOnnxOfflineRecognizerConfig()
        config.feat_config.sample_rate = Int32(WaveReader.sampleRate)
        config.feat_config.feature_dim = 80
        config.model_config.nemo_ctc.model = strings.add(modelPath)
        config.model_config.tokens = strings.add(tokensPath)
        config.model_config.num_threads = Self.threads
        config.model_config.provider = strings.add("cpu")
        config.decoding_method = strings.add("greedy_search")

        guard let created = SherpaOnnxCreateOfflineRecognizer(&config) else {
          strings.free()
          throw SpeechEngineError.createFailed("transcriber")
        }
        lock.withLock {
          recognizer = created
          recognizerStrings = strings
        }
        promise.resolve()
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  func transcribe(recordingPath: String, start: Double, end: Double) throws -> any Promise<String> {
    let promise = Promise_swift__String.pending()
    queue.async { [self] in
      do {
        guard let recognizer = lock.withLock({ recognizer }) else { throw SpeechEngineError.transcriberNotLoaded }
        let samples = try audio.slice(at: recordingPath, start: start, end: end)
        guard samples.isEmpty == false, let stream = SherpaOnnxCreateOfflineStream(recognizer) else {
          promise.resolve(result: "")
          return
        }
        defer { SherpaOnnxDestroyOfflineStream(stream) }
        samples.withUnsafeBufferPointer { buffer in
          SherpaOnnxAcceptWaveformOffline(stream, Int32(WaveReader.sampleRate), buffer.baseAddress, Int32(buffer.count))
        }
        SherpaOnnxDecodeOfflineStream(recognizer, stream)
        var text = ""
        if let result = SherpaOnnxGetOfflineStreamResult(stream) {
          if let cText = result.pointee.text { text = String(cString: cText) }
          SherpaOnnxDestroyOfflineRecognizerResult(result)
        }
        promise.resolve(result: text.trimmingCharacters(in: .whitespacesAndNewlines))
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  /// Frees the recognizer after any queued work finishes, so a run in progress never sees a freed handle.
  func unloadTranscriber() throws {
    lock.withLock { transcriberUnloadPending = true }
    queue.async { [self] in freeTranscriber() }
  }

  private func freeTranscriber() {
    lock.withLock {
      if let recognizer { SherpaOnnxDestroyOfflineRecognizer(recognizer) }
      recognizer = nil
      recognizerStrings.free()
      transcriberUnloadPending = false
    }
    audio.clear()
  }
}

/// Carries a Swift closure through sherpa-onnx's C progress callback.
private final class ProgressBox {
  let report: (Double) -> Void
  init(_ report: @escaping (Double) -> Void) { self.report = report }
}

/// C strings that must outlive a sherpa-onnx object created from a config.
struct CStrings {
  private var pointers: [UnsafeMutablePointer<CChar>] = []

  mutating func add(_ value: String) -> UnsafePointer<CChar> {
    let pointer = strdup(value)!
    pointers.append(pointer)
    return UnsafePointer(pointer)
  }

  mutating func free() {
    for pointer in pointers { Foundation.free(pointer) }
    pointers.removeAll()
  }
}
