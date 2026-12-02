import { measure } from '../monitoring/measure'
import { backgroundWork } from '../services'

/**
 * Runs `work` with extra background time from iOS, so leaving the app mid-analysis doesn't stop it
 * right away. If iOS ends that time first, Measure gets an event and a warning log.
 */
export async function withBackgroundTime<T>(name: string, work: () => Promise<T>): Promise<T> {
  const id = backgroundWork.begin(name, () => {
    measure.event('background_time_expired', { work: name })
    measure.warn(`iOS ended background time before ${name} finished`, { work: name })
  })
  try {
    return await work()
  } finally {
    backgroundWork.end(id)
  }
}
