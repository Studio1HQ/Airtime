export type AttributeValue = string | number | boolean
export type Attributes = Record<string, AttributeValue>

/** A timed operation. Mirrors Measure spans: attributes, checkpoints, an ok or error status. */
export interface Span {
  setAttribute(key: string, value: AttributeValue): void
  setAttributes(attributes: Attributes): void
  checkpoint(name: string): void
  end(ok: boolean): void
}

/** What app code needs from a monitoring backend. Measure implements it in `measure.ts`. */
export interface Monitor {
  readonly enabled: boolean
  event(name: string, attributes?: Attributes): void
  screen(name: string, attributes?: Attributes): void
  /** Reports a handled error. Accepts anything a `catch` block can receive. */
  error(error: unknown, attributes?: Attributes): void
  info(message: string, attributes?: Attributes): void
  warn(message: string, attributes?: Attributes): void
  startSpan(name: string, parent?: Span): Span
}

/** Runs `work` inside a span. The span ends with an error status if `work` throws. */
export async function withSpan<T>(
  monitor: Monitor,
  name: string,
  work: (span: Span) => Promise<T>,
  options: { parent?: Span; attributes?: Attributes } = {},
): Promise<T> {
  const span = monitor.startSpan(name, options.parent)
  if (options.attributes !== undefined) span.setAttributes(options.attributes)
  try {
    const result = await work(span)
    span.end(true)
    return result
  } catch (error) {
    span.setAttribute('error', errorMessage(error))
    span.end(false)
    throw error
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return 'Unknown error'
}
