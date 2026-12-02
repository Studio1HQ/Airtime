import { useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { ProgressBar } from '../components/ProgressBar'
import { Screen } from '../components/Screen'
import { ACTIVE_POLICY } from '../config'
import { installBundles, isReady, type DownloadProgress } from '../features/models/modelManager'
import { allBundles, bundleSizeBytes, formatBytes, type ModelBundle } from '../features/models/registry'
import { measure } from '../monitoring/measure'
import { errorMessage } from '../monitoring/types'
import { modelStore } from '../services'
import { colors, spacing } from '../theme'

export function ModelsScreen() {
  const device = modelStore.deviceInfo()
  const bundles = allBundles
  const [progress, setProgress] = useState<DownloadProgress | undefined>()
  const [error, setError] = useState<string | undefined>()
  const [, setRevision] = useState(0)

  async function downloadAll() {
    setError(undefined)
    try {
      await installBundles(modelStore, measure, bundles, { resumable: ACTIVE_POLICY.resumableDownloads, onProgress: setProgress })
    } catch (failure) {
      measure.error(failure, { screen: 'Models', action: 'download_all' })
      setError(errorMessage(failure))
    } finally {
      setProgress(undefined)
      setRevision((value) => value + 1)
    }
  }

  const ready = isReady(modelStore, bundles)

  return (
    <Screen>
      <Card title="This phone">
        <Text color={colors.text}>{`${formatBytes(device.physicalMemoryBytes)} RAM · ${formatBytes(device.freeDiskBytes)} free`}</Text>
        <Text fontSize={13} color={colors.textMuted}>
          {`Total download: ${formatBytes(bundleSizeBytes(bundles))}. Files are checked against their SHA-256 before use.`}
        </Text>
      </Card>

      {bundles.map((bundle) => (
        <BundleRow key={bundle.id} bundle={bundle} installed={isReady(modelStore, [bundle])} />
      ))}

      {progress === undefined ? null : (
        <Card title="Downloading">
          <ProgressBar fraction={progress.fraction} />
          <Text fontSize={13} color={colors.textMuted}>
            {`${progress.currentFile} · ${formatBytes(progress.receivedBytes)} of ${formatBytes(progress.totalBytes)}`}
          </Text>
        </Card>
      )}
      {error === undefined ? null : <Text color={colors.danger} layout={{ marginBottom: spacing.md }}>{error}</Text>}
      {ready ? null : <Button title="Download models" icon="arrow.down.circle" disabled={progress !== undefined} onPress={downloadAll} />}
    </Screen>
  )
}

function BundleRow({ bundle, installed }: { bundle: ModelBundle; installed: boolean }) {
  return (
    <Card>
      <View layout={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text fontWeight="semibold" color={colors.text}>{bundle.label}</Text>
        <Text color={installed ? colors.accent : colors.textMuted}>{installed ? 'Ready' : formatBytes(bundleSizeBytes([bundle]))}</Text>
      </View>
      <Text fontSize={13} color={colors.textMuted}>{`${bundle.role} · ${bundle.license}`}</Text>
    </Card>
  )
}
