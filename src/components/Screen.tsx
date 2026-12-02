import type { ReactNode } from 'react'
import { ScrollView, ScrollViewContent } from 'nitro-ui-renderer'
import { colors, spacing } from '../theme'

/** A scrolling page. Inside a navigation stack, iOS adds the bar and safe-area insets itself. */
export function Screen({ children }: { children: ReactNode }) {
  return (
    <ScrollView layout={{ flex: 1 }} style={{ background: colors.background }} showsVerticalScrollIndicator={false}>
      <ScrollViewContent layout={{ padding: spacing.lg, paddingBottom: 48 }}>{children}</ScrollViewContent>
    </ScrollView>
  )
}
