import type { ReactNode } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { cardShadow, colors, radius, spacing } from '../theme'

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View
      layout={{ padding: spacing.lg, marginBottom: spacing.md, gap: spacing.md }}
      style={{ background: colors.surface, cornerRadius: radius.lg, boxShadow: cardShadow }}
    >
      {title === undefined ? null : <SectionLabel>{title}</SectionLabel>}
      {children}
    </View>
  )
}

export function SectionLabel({ children }: { children: string }) {
  return (
    <Text fontSize={12} fontWeight="semibold" color={colors.textFaint}>
      {children.toUpperCase()}
    </Text>
  )
}
