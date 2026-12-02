import Foundation
internal import NitroModules
internal import llama

enum LanguageModelError: LocalizedError {
  case notLoaded
  case loadFailed(String)
  case contextFailed
  case promptTooLong(Int, Int)
  case decodeFailed(Int32)

  var errorDescription: String? {
    switch self {
    case .notLoaded: return "The language model is not loaded"
    case let .loadFailed(path): return "llama.cpp could not load \(URL(fileURLWithPath: path).lastPathComponent)"
    case .contextFailed: return "llama.cpp could not create a context. The device may be out of memory."
    case let .promptTooLong(tokens, context): return "The prompt has \(tokens) tokens but the context holds \(context)"
    case let .decodeFailed(code): return "llama.cpp failed to process tokens (code \(code))"
    }
  }
}

/// Runs a small GGUF model (Liquid AI LFM2.5) with llama.cpp. Loading and generation happen on a
/// dedicated serial queue. Tokens stream back to JavaScript as they are produced.
///
/// Sampling follows the LFM2.5 model card: temperature 0.1, min-p 0.15,
/// repetition penalty 1.05.
final class HybridLanguageModel: HybridLanguageModelSpec {
  private static let backendReady: Void = { llama_backend_init() }()
  private static let threads = Int32(max(1, min(6, ProcessInfo.processInfo.activeProcessorCount - 2)))

  private let queue = DispatchQueue(label: "airtime.llm", qos: .userInitiated)
  private let lock = NSLock()
  private var model: OpaquePointer?
  private var context: OpaquePointer?
  private var cancelled = false

  var isLoaded: Bool { lock.withLock { context != nil } }

  deinit {
    freeResources()
  }

  func load(modelPath: String, contextTokens: Double, gpuLayers: Double) throws -> any Promise<Void> {
    let promise = Promise_void.pending()
    queue.async { [self] in
      _ = Self.backendReady
      freeResources()

      var modelParams = llama_model_default_params()
      #if targetEnvironment(simulator)
        // The Simulator's Metal does not support llama.cpp's kernels, so it runs on the CPU.
        modelParams.n_gpu_layers = 0
      #else
        modelParams.n_gpu_layers = Int32(gpuLayers)
      #endif

      guard let loadedModel = llama_model_load_from_file(modelPath, modelParams) else {
        promise.reject(error: LanguageModelError.loadFailed(modelPath))
        return
      }
      var contextParams = llama_context_default_params()
      contextParams.n_ctx = UInt32(contextTokens)
      contextParams.n_threads = Self.threads
      contextParams.n_threads_batch = Self.threads
      guard let loadedContext = llama_init_from_model(loadedModel, contextParams) else {
        llama_model_free(loadedModel)
        promise.reject(error: LanguageModelError.contextFailed)
        return
      }
      lock.withLock {
        model = loadedModel
        context = loadedContext
      }
      promise.resolve()
    }
    return promise
  }

  func generate(
    systemPrompt: String,
    userPrompt: String,
    maxTokens: Double,
    onToken: any Callback<(String), Void>
  ) throws -> any Promise<GenerationStats> {
    let promise = Promise___AirtimeML__GenerationStats.pending()
    lock.withLock { cancelled = false }
    queue.async { [self] in
      do {
        let stats = try runGeneration(system: systemPrompt, user: userPrompt, maxTokens: Int(maxTokens)) { piece in
          onToken.callAndForget(piece)
        }
        promise.resolve(result: stats)
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  func cancel() throws {
    lock.withLock { cancelled = true }
  }

  func unload() throws {
    queue.async { [self] in freeResources() }
  }

  // MARK: - Generation

  private func runGeneration(
    system: String,
    user: String,
    maxTokens: Int,
    emit: (String) -> Void
  ) throws -> GenerationStats {
    guard let (model, context) = lock.withLock({ () -> (OpaquePointer, OpaquePointer)? in
      guard let model, let context else { return nil }
      return (model, context)
    }) else { throw LanguageModelError.notLoaded }

    let started = DispatchTime.now()
    let vocab = llama_model_get_vocab(model)
    llama_memory_clear(llama_get_memory(context), true)

    let prompt = formatChat(model: model, system: system, user: user)
    let promptTokens = tokenize(vocab: vocab, text: prompt)
    let contextSize = Int(llama_n_ctx(context))
    guard promptTokens.count + maxTokens <= contextSize else {
      throw LanguageModelError.promptTooLong(promptTokens.count, contextSize)
    }

    let sampler = makeSampler(vocab: vocab)
    defer { llama_sampler_free(sampler) }
    guard let batch = llama_batch_ext_init(context) else { throw LanguageModelError.contextFailed }
    defer { llama_batch_ext_free(batch) }

    // Feed the prompt in chunks no larger than the context's batch size.
    let chunkSize = max(1, Int(llama_n_batch(context)))
    var position: Int32 = 0
    var chunkStart = 0
    while chunkStart < promptTokens.count {
      let chunkEnd = min(chunkStart + chunkSize, promptTokens.count)
      llama_batch_ext_clear(batch)
      for index in chunkStart..<chunkEnd {
        add(batch, token: promptTokens[index], position: position, logits: index == promptTokens.count - 1)
        position += 1
      }
      let code = llama_process(context, LLAMA_PROCESS_TYPE_DECODE, batch)
      guard code == 0 else { throw LanguageModelError.decodeFailed(code) }
      chunkStart = chunkEnd
    }

    var firstTokenMs: Double = 0
    var generated = 0
    var pending: [CChar] = []
    let generationStarted = DispatchTime.now()

    while generated < maxTokens {
      if lock.withLock({ cancelled }) { break }
      let token = llama_sampler_sample(sampler, context, -1)
      if llama_vocab_is_eog(vocab, token) { break }
      if generated == 0 { firstTokenMs = milliseconds(since: started) }
      generated += 1

      pending.append(contentsOf: piece(vocab: vocab, token: token))
      if let text = String(validatingUTF8: pending + [0]) {
        pending.removeAll()
        if text.isEmpty == false { emit(text) }
      }

      llama_batch_ext_clear(batch)
      add(batch, token: token, position: position, logits: true)
      position += 1
      let code = llama_process(context, LLAMA_PROCESS_TYPE_DECODE, batch)
      guard code == 0 else { throw LanguageModelError.decodeFailed(code) }
    }

    let generationSeconds = max(milliseconds(since: generationStarted) / 1000, 0.001)
    return GenerationStats(
      promptTokens: Double(promptTokens.count),
      generatedTokens: Double(generated),
      firstTokenMs: firstTokenMs,
      tokensPerSecond: Double(generated) / generationSeconds
    )
  }

  /// Uses the chat template stored in the GGUF file, falling back to ChatML (LFM2's format).
  private func formatChat(model: OpaquePointer, system: String, user: String) -> String {
    let fallback = "<|im_start|>system\n\(system)<|im_end|>\n<|im_start|>user\n\(user)<|im_end|>\n<|im_start|>assistant\n"
    guard let template = llama_model_chat_template(model, nil) else { return fallback }

    return system.withCString { systemC in
      user.withCString { userC in
        "system".withCString { systemRole in
          "user".withCString { userRole in
            let messages = [
              llama_chat_message(role: systemRole, content: systemC),
              llama_chat_message(role: userRole, content: userC),
            ]
            var buffer = [CChar](repeating: 0, count: (system.utf8.count + user.utf8.count) * 2 + 512)
            var length = llama_chat_apply_template(template, messages, messages.count, true, &buffer, Int32(buffer.count))
            if length > Int32(buffer.count) {
              buffer = [CChar](repeating: 0, count: Int(length) + 1)
              length = llama_chat_apply_template(template, messages, messages.count, true, &buffer, Int32(buffer.count))
            }
            guard length > 0 else { return fallback }
            return String(decoding: buffer.prefix(Int(length)).map { UInt8(bitPattern: $0) }, as: UTF8.self)
          }
        }
      }
    }
  }

  private func tokenize(vocab: OpaquePointer?, text: String) -> [llama_token] {
    let utf8Count = Int32(text.utf8.count)
    var tokens = [llama_token](repeating: 0, count: Int(utf8Count) + 16)
    var count = llama_tokenize(vocab, text, utf8Count, &tokens, Int32(tokens.count), true, true)
    if count < 0 {
      tokens = [llama_token](repeating: 0, count: Int(-count))
      count = llama_tokenize(vocab, text, utf8Count, &tokens, Int32(tokens.count), true, true)
    }
    return Array(tokens.prefix(Int(max(count, 0))))
  }

  private func piece(vocab: OpaquePointer?, token: llama_token) -> [CChar] {
    var buffer = [CChar](repeating: 0, count: 64)
    var count = llama_token_to_piece(vocab, token, &buffer, Int32(buffer.count), 0, false)
    if count < 0 {
      buffer = [CChar](repeating: 0, count: Int(-count))
      count = llama_token_to_piece(vocab, token, &buffer, Int32(buffer.count), 0, false)
    }
    return Array(buffer.prefix(Int(max(count, 0))))
  }

  private func makeSampler(vocab: OpaquePointer?) -> UnsafeMutablePointer<llama_sampler> {
    let chain = llama_sampler_chain_init(llama_sampler_chain_default_params())!
    llama_sampler_chain_add(chain, llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 64, 1.05, 0, 0))
    llama_sampler_chain_add(chain, llama_sampler_init_min_p(0.15, 1))
    llama_sampler_chain_add(chain, llama_sampler_init_temp(0.1))
    llama_sampler_chain_add(chain, llama_sampler_init_dist(UInt32(LLAMA_DEFAULT_SEED)))
    return chain
  }

  private func add(_ batch: OpaquePointer, token: llama_token, position: Int32, logits: Bool) {
    let index = llama_batch_ext_add_token(batch, 0, token)
    guard index >= 0 else { return }
    var pos = position
    llama_batch_ext_set_pos(batch, index, &pos)
    llama_batch_ext_set_output_logits(batch, index, logits)
  }

  private func freeResources() {
    lock.withLock {
      if let context { llama_free(context) }
      if let model { llama_model_free(model) }
      context = nil
      model = nil
    }
  }

  private func milliseconds(since start: DispatchTime) -> Double {
    Double(DispatchTime.now().uptimeNanoseconds - start.uptimeNanoseconds) / 1_000_000
  }
}
