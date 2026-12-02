import { MeasureBridge, type MeasureSpan } from 'app-measurebridge'
import type { AttributeValue, Attributes, Monitor, Span } from './types'

/**
 * The app's single connection to Measure. Native code in `Modules/MeasureBridge`
 * forwards each call to the Measure iOS SDK, which AppDelegate starts before JavaScript runs.
 *
 * Measure already records crashes, app hangs, URLSession requests, launch time, memory and
 * view controller lifecycle on its own. This wrapper adds what only JavaScript knows:
 * screen names, handled JS errors, custom events and spans around the on-device AI work.
 */
const bridge = new MeasureBridge()

class MeasureSpanHandle implements Span {
  constructor(readonly native: MeasureSpan) {}

  setAttribute(key: string, value: AttributeValue): void {
    if (typeof value === 'string') this.native.setStringAttribute(key, value)
    else if (typeof value === 'number') this.native.setNumberAttribute(key, value)
    else this.native.setBooleanAttribute(key, value)
  }

  setAttributes(attributes: Attributes): void {
    for (const [key, value] of Object.entries(attributes)) this.setAttribute(key, value)
  }

  checkpoint(name: string): void {
    this.native.setCheckpoint(name)
  }

  end(ok: boolean): void {
    this.native.end(ok)
  }
}

export const measure: Monitor = {
  get enabled() {
    return bridge.isEnabled
  },

  event(name, attributes = {}) {
    bridge.trackEvent(name, JSON.stringify(attributes))
  },

  screen(name, attributes = {}) {
    bridge.trackScreenView(name, JSON.stringify(attributes))
  },

  error(error, attributes = {}) {
    const normalized = normalizeError(error)
    bridge.trackError(normalized.name, normalized.message, normalized.stack, JSON.stringify(attributes))
  },

  info(message, attributes = {}) {
    bridge.logInfo(message, JSON.stringify(attributes))
  },

  warn(message, attributes = {}) {
    bridge.logWarning(message, JSON.stringify(attributes))
  },

  startSpan(name, parent) {
    const native =
      parent instanceof MeasureSpanHandle ? bridge.startChildSpan(name, parent.native) : bridge.startSpan(name)
    return new MeasureSpanHandle(native)
  },
}

/** Measure's current session ID, for showing in Settings and linking a bug to its session. */
export function measureSessionId(): string | undefined {
  return bridge.getSessionId()
}

/** Crashes the app natively. Measure uploads the crash the next time the app opens. */
export function crashForTesting(): void {
  measure.event('test_crash')
  bridge.crashForTesting()
}

function normalizeError(error: unknown): { name: string; message: string; stack: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack ?? '' }
  }
  return { name: 'NonError', message: String(error), stack: '' }
}
