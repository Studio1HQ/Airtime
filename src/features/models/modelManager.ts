import type { ModelInstaller } from '../pipeline/engines'
import type { Monitor, Span } from '../../monitoring/types'
import { withSpan } from '../../monitoring/types'
import { bundleSizeBytes, formatBytes, type ModelBundle, type ModelFile } from './registry'

export interface DownloadProgress {
  /** 0 to 1 across every file still to download. */
  fraction: number
  receivedBytes: number
  totalBytes: number
  currentFile: string
}

export function missingFiles(installer: ModelInstaller, bundles: readonly ModelBundle[]): ModelFile[] {
  const missing: ModelFile[] = []
  for (const bundle of bundles) {
    for (const file of bundle.files) {
      if (installer.isInstalled(file) === false) missing.push(file)
    }
  }
  return missing
}

export function isReady(installer: ModelInstaller, bundles: readonly ModelBundle[]): boolean {
  return missingFiles(installer, bundles).length === 0
}

/**
 * Downloads whatever is missing, one file at a time, inside a `models_download` span with a
 * child span per file. The requests themselves go through URLSession, so Measure's network
 * monitoring records each one (status, duration, failures) without extra code.
 */
// The Models screen and a recap can both ask for downloads. Running installs one at a time means
// the second caller finds the files already there instead of downloading them twice.
let activeInstall: Promise<void> = Promise.resolve()

export function installBundles(
  installer: ModelInstaller,
  monitor: Monitor,
  bundles: readonly ModelBundle[],
  options: { resumable: boolean; onProgress?: (progress: DownloadProgress) => void; parent?: Span },
): Promise<void> {
  const run = activeInstall.catch(() => undefined).then(() => installNow(installer, monitor, bundles, options))
  activeInstall = run
  return run
}

async function installNow(
  installer: ModelInstaller,
  monitor: Monitor,
  bundles: readonly ModelBundle[],
  options: { resumable: boolean; onProgress?: (progress: DownloadProgress) => void; parent?: Span },
): Promise<void> {
  const files = missingFiles(installer, bundles)
  if (files.length === 0) return

  const totalBytes = files.reduce((sum, file) => sum + file.sizeBytes, 0)
  const device = installer.deviceInfo()
  if (device.freeDiskBytes > 0 && device.freeDiskBytes < totalBytes * 1.1) {
    const error = new Error(`Not enough free space: need ${formatBytes(totalBytes)}, have ${formatBytes(device.freeDiskBytes)}`)
    monitor.error(error, { stage: 'models_download', needed_bytes: totalBytes, free_bytes: device.freeDiskBytes })
    throw error
  }

  monitor.event('models_download_started', { files: files.length, total_mb: Math.round(totalBytes / 1e6) })

  await withSpan(
    monitor,
    'models_download',
    async (batch) => {
      let completedBytes = 0
      for (const file of files) {
        await withSpan(
          monitor,
          'model_download',
          async (span) => {
            const started = Date.now()
            await installer.download(file, options.resumable, (received) => {
              options.onProgress?.({
                fraction: totalBytes > 0 ? (completedBytes + received) / totalBytes : 1,
                receivedBytes: completedBytes + received,
                totalBytes,
                currentFile: file.fileName,
              })
            })
            const seconds = Math.max((Date.now() - started) / 1000, 0.001)
            span.setAttributes({ seconds: round(seconds), mb_per_second: round(file.sizeBytes / 1e6 / seconds) })
          },
          {
            parent: batch,
            attributes: { file: file.fileName, size_mb: round(file.sizeBytes / 1e6), resumable: options.resumable },
          },
        )
        completedBytes += file.sizeBytes
        batch.checkpoint(`downloaded_${file.fileName}`)
      }
    },
    {
      parent: options.parent,
      attributes: { files: files.length, total_mb: round(totalBytes / 1e6), bundle_mb: round(bundleSizeBytes(bundles) / 1e6) },
    },
  )

  monitor.event('models_download_completed', { files: files.length, total_mb: Math.round(totalBytes / 1e6) })
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
