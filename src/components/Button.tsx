import { Text, View } from 'nitro-ui-renderer'
import { colors, radius, spacing } from '../theme'
import { Icon } from './Icon'
import { Pressable } from './Pressable'

interface Props {
  title: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'danger'
  icon?: string
  disabled?: boolean
}

export function Button({ title, onPress, variant = 'primary', icon, disabled }: Props) {
  const background = variant === 'primary' ? colors.text : variant === 'danger' ? colors.dangerSoft : colors.surfaceMuted
  const foreground = variant === 'primary' ? colors.onAccent : variant === 'danger' ? colors.danger : colors.text
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      layout={{ paddingVertical: 15, paddingHorizontal: spacing.lg }}
      style={{ background, cornerRadius: radius.pill }}
    >
      <View layout={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm }}>
        {icon === undefined ? null : <Icon name={icon} size={17} color={foreground} />}
        <Text fontWeight="semibold" color={foreground}>
          {title}
        </Text>
      </View>
    </Pressable>
  )
}
