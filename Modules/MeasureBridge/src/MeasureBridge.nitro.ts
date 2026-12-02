import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/MeasureBridge'
export * from '#nitro/MeasureSpan'

/**
 * A running Measure span. Created natively by `MeasureBridge.startSpan`.
 * Attribute keys follow Measure's limits: letters, numbers, `-` and `_`, up to 256 characters.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridMeasureSpan' } })
export declare class MeasureSpan extends HybridObject {
  readonly spanId: string
  readonly traceId: string
  setStringAttribute(key: string, value: string): void
  setNumberAttribute(key: string, value: number): void
  setBooleanAttribute(key: string, value: boolean): void
  setCheckpoint(name: string): void
  /** Sets the status (`ok` when true, `error` when false) and ends the span. */
  end(ok: boolean): void
}

/**
 * Thin bridge from NitroUI's JavaScript to the Measure iOS SDK.
 * The SDK itself is initialized in AppDelegate, before JavaScript starts.
 * Attributes are passed as a JSON object of string, number and boolean values.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridMeasureBridge' } })
export declare class MeasureBridge extends HybridObject {
  public constructor()
  /** False when no API key was configured, so every call is a no-op. */
  readonly isEnabled: boolean
  trackEvent(name: string, attributesJson: string): void
  trackScreenView(name: string, attributesJson: string): void
  /** Reports a handled JavaScript error. The JS stack is attached as an error log. */
  trackError(name: string, message: string, stack: string, attributesJson: string): void
  logInfo(message: string, attributesJson: string): void
  logWarning(message: string, attributesJson: string): void
  logError(message: string, attributesJson: string): void
  startSpan(name: string): MeasureSpan
  startChildSpan(name: string, parent: MeasureSpan): MeasureSpan
  setUserId(userId: string): void
  getSessionId(): string | undefined
  /** Epoch milliseconds from Measure's monotonic clock. */
  getCurrentTime(): number
  /** Stops the app with a native crash, to confirm crash reports reach Measure. */
  crashForTesting(): void
}
