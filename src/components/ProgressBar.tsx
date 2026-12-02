import { View } from 'nitro-ui-renderer'
import { colors, radius } from '../theme'

export function ProgressBar({ fraction, color = colors.accent, height = 8 }: { fraction: number; color?: string; height?: number }) {
  const percent = Math.round(Math.min(Math.max(fraction, 0), 1) * 1000) / 10
  return (
    <View layout={{ height, overflow: 'hidden' }} style={{ background: colors.surfaceMuted, cornerRadius: radius.pill }}>
      <View layout={{ height, width: `${percent}%` }} style={{ background: color, cornerRadius: radius.pill }} />
    </View>
  )
}
