import type { Navigation } from '../app/routes'
import { listRecaps } from '../storage/recaps'
import { audioRecorder, launchEnvironment } from '../services'

/**
 * Scripted Simulator demos, for screenshots and repeatable Measure runs. Set `AIRTIME_DEMO` at launch:
 *
 *   SIMCTL_CHILD_AIRTIME_DEMO=sample xcrun simctl launch <device> com.studio1hq.airtime
 *
 * Values: `sample` (analyze the bundled clip), `record`, `models`, `settings`, `recap` (latest).
 * Without the variable the app starts normally.
 */
let handled = false

export async function runDemoLaunch(navigation: Navigation): Promise<void> {
  // Once per launch: Home mounts again after a recap, and must not start another run.
  if (handled) return
  handled = true
  const demo = launchEnvironment.value('AIRTIME_DEMO')
  switch (demo) {
    case 'sample': {
      const recording = await audioRecorder.importSample()
      navigation.push('Processing', { ...recording, title: 'Sample conversation' })
      return
    }
    case 'record':
      navigation.push('Record')
      return
    case 'models':
      navigation.push('Models')
      return
    case 'settings':
      navigation.push('Settings')
      return
    case 'recap': {
      const latest = listRecaps()[0]
      if (latest !== undefined) navigation.push('Recap', { id: latest.id })
      return
    }
    default:
      return
  }
}
