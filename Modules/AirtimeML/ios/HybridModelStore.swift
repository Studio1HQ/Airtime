import CryptoKit
import Foundation
internal import NitroModules

enum ModelStoreError: LocalizedError {
  case httpStatus(Int, String)
  case checksumMismatch(String)
  case sizeMismatch(String, expected: Int64, actual: Int64)
  case invalidURL(String)

  var errorDescription: String? {
    switch self {
    case let .httpStatus(code, file): return "Download of \(file) failed with HTTP \(code)"
    case let .checksumMismatch(file): return "\(file) did not match its SHA-256"
    case let .sizeMismatch(file, expected, actual): return "\(file) is \(actual) bytes, expected \(expected)"
    case let .invalidURL(url): return "Invalid model URL: \(url)"
    }
  }
}

/// Downloads model files with URLSession (which Measure's network monitoring records on its own),
/// keeps resume data when a download is interrupted, and only moves a file into place after its
/// SHA-256 matches. A file at its final path is therefore always complete and verified.
final class HybridModelStore: HybridModelStoreSpec {
  private let fileManager = FileManager.default
  private let downloader = Downloader()

  let directory: String

  override init() throws {
    let base = try FileManager.default.url(
      for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    var models = base.appendingPathComponent("Models", isDirectory: true)
    try FileManager.default.createDirectory(at: models, withIntermediateDirectories: true)
    // Models can be downloaded again, so keep them out of iCloud backups.
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? models.setResourceValues(values)
    directory = models.path
    try super.init()
  }

  func deviceInfo() throws -> DeviceInfo {
    let url = URL(fileURLWithPath: directory)
    let free = (try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?
      .volumeAvailableCapacityForImportantUsage ?? 0
    #if targetEnvironment(simulator)
      let isSimulator = true
    #else
      let isSimulator = false
    #endif
    return DeviceInfo(
      physicalMemoryBytes: Double(ProcessInfo.processInfo.physicalMemory),
      freeDiskBytes: Double(free),
      isSimulator: isSimulator
    )
  }

  func isInstalled(file: ModelFileSpec) throws -> Bool {
    let path = finalURL(file).path
    guard let size = (try? fileManager.attributesOfItem(atPath: path))?[.size] as? NSNumber else { return false }
    return size.int64Value == Int64(file.sizeBytes)
  }

  func pathFor(file: ModelFileSpec) throws -> String {
    finalURL(file).path
  }

  func download(
    file: ModelFileSpec,
    resumable: Bool,
    onProgress: any Callback<(Double, Double), Void>
  ) throws -> any Promise<Void> {
    guard let url = URL(string: file.url) else { throw ModelStoreError.invalidURL(file.url) }
    let promise = Promise_void.pending()
    let resumeURL = resumeDataURL(file)
    let resumeData = resumable ? try? Data(contentsOf: resumeURL) : nil
    if resumable == false { try? fileManager.removeItem(at: resumeURL) }

    downloader.start(
      key: file.fileName,
      url: url,
      resumeData: resumeData,
      onProgress: { received, total in
        onProgress.callAndForget(Double(received), Double(total > 0 ? total : Int64(file.sizeBytes)))
      },
      onComplete: { [weak self] result in
        guard let self else { return }
        switch result {
        case let .success(location):
          do {
            try self.install(downloaded: location, as: file)
            try? self.fileManager.removeItem(at: resumeURL)
            promise.resolve()
          } catch {
            // A failed hash check or move leaves the temp file behind; it can be 219 MB.
            try? self.fileManager.removeItem(at: location)
            promise.reject(error: error)
          }
        case let .failure(error, partial):
          // Keep fresh resume data, and drop old data that can't be used again (HTTP errors give none,
          // and Hugging Face's signed CDN redirects expire), so the next attempt doesn't reuse it forever.
          if resumable, let partial {
            try? partial.write(to: resumeURL)
          } else {
            try? self.fileManager.removeItem(at: resumeURL)
          }
          promise.reject(error: error)
        }
      }
    )
    return promise
  }

  func cancel(file: ModelFileSpec) throws {
    downloader.cancel(key: file.fileName)
  }

  func remove(file: ModelFileSpec) throws {
    try? fileManager.removeItem(at: finalURL(file))
    try? fileManager.removeItem(at: resumeDataURL(file))
  }

  // MARK: - Files

  private func finalURL(_ file: ModelFileSpec) -> URL {
    URL(fileURLWithPath: directory).appendingPathComponent(file.fileName)
  }

  private func resumeDataURL(_ file: ModelFileSpec) -> URL {
    URL(fileURLWithPath: directory).appendingPathComponent(".\(file.fileName).resume")
  }

  /// Checks size and SHA-256, then moves the file into place.
  private func install(downloaded location: URL, as file: ModelFileSpec) throws {
    let attributes = try fileManager.attributesOfItem(atPath: location.path)
    let size = (attributes[.size] as? NSNumber)?.int64Value ?? -1
    guard size == Int64(file.sizeBytes) else {
      try? fileManager.removeItem(at: location)
      throw ModelStoreError.sizeMismatch(file.fileName, expected: Int64(file.sizeBytes), actual: size)
    }
    guard try sha256(of: location) == file.sha256.lowercased() else {
      try? fileManager.removeItem(at: location)
      throw ModelStoreError.checksumMismatch(file.fileName)
    }
    let destination = finalURL(file)
    try? fileManager.removeItem(at: destination)
    try fileManager.moveItem(at: location, to: destination)
  }

  private func sha256(of url: URL) throws -> String {
    let handle = try FileHandle(forReadingFrom: url)
    defer { try? handle.close() }
    var hasher = SHA256()
    while let chunk = try handle.read(upToCount: 4 * 1024 * 1024), chunk.isEmpty == false {
      hasher.update(data: chunk)
    }
    return hasher.finalize().map { String(format: "%02x", $0) }.joined()
  }
}

/// One URLSession with a delegate, so downloads report progress and hand back resume data.
private final class Downloader: NSObject, URLSessionDownloadDelegate {
  enum Outcome {
    case success(URL)
    case failure(Error, resumeData: Data?)
  }

  private struct Job {
    let key: String
    let onProgress: (Int64, Int64) -> Void
    let onComplete: (Outcome) -> Void
    var lastReport: TimeInterval = 0
  }

  private let lock = NSLock()
  private var jobs: [Int: Job] = [:]
  private var tasksByKey: [String: URLSessionDownloadTask] = [:]
  private lazy var session: URLSession = {
    let configuration = URLSessionConfiguration.default
    configuration.waitsForConnectivity = true
    configuration.timeoutIntervalForResource = 60 * 60
    return URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
  }()

  func start(
    key: String,
    url: URL,
    resumeData: Data?,
    onProgress: @escaping (Int64, Int64) -> Void,
    onComplete: @escaping (Outcome) -> Void
  ) {
    let task = resumeData.map { session.downloadTask(withResumeData: $0) } ?? session.downloadTask(with: url)
    lock.withLock {
      jobs[task.taskIdentifier] = Job(key: key, onProgress: onProgress, onComplete: onComplete)
      tasksByKey[key] = task
    }
    task.resume()
  }

  func cancel(key: String) {
    let task = lock.withLock { tasksByKey[key] }
    task?.cancel()
  }

  func urlSession(
    _ session: URLSession,
    downloadTask: URLSessionDownloadTask,
    didWriteData _: Int64,
    totalBytesWritten: Int64,
    totalBytesExpectedToWrite: Int64
  ) {
    let now = Date().timeIntervalSince1970
    let job: Job? = lock.withLock {
      guard var job = jobs[downloadTask.taskIdentifier], now - job.lastReport >= 0.2 else { return nil }
      job.lastReport = now
      jobs[downloadTask.taskIdentifier] = job
      return job
    }
    job?.onProgress(totalBytesWritten, totalBytesExpectedToWrite)
  }

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
    guard let job = lock.withLock({ jobs[downloadTask.taskIdentifier] }) else { return }
    if let response = downloadTask.response as? HTTPURLResponse, (200..<300).contains(response.statusCode) == false {
      finish(downloadTask, .failure(ModelStoreError.httpStatus(response.statusCode, job.key), resumeData: nil))
      return
    }
    // The system deletes `location` when this method returns, so move it first.
    let kept = location.deletingLastPathComponent().appendingPathComponent("\(UUID().uuidString).download")
    do {
      try FileManager.default.moveItem(at: location, to: kept)
      job.onProgress(downloadTask.countOfBytesReceived, downloadTask.countOfBytesExpectedToReceive)
      finish(downloadTask, .success(kept))
    } catch {
      finish(downloadTask, .failure(error, resumeData: nil))
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let error else { return }
    let resumeData = (error as NSError).userInfo[NSURLSessionDownloadTaskResumeData] as? Data
    finish(task, .failure(error, resumeData: resumeData))
  }

  private func finish(_ task: URLSessionTask, _ outcome: Outcome) {
    let job: Job? = lock.withLock {
      let job = jobs.removeValue(forKey: task.taskIdentifier)
      if let job { tasksByKey.removeValue(forKey: job.key) }
      return job
    }
    job?.onComplete(outcome)
  }
}
