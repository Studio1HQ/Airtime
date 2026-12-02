import { Text, View } from 'nitro-ui-renderer'
import { speakerColor, speakerSoftColor } from '../theme'

export function SpeakerAvatar({ speaker, size = 36 }: { speaker: number; size?: number }) {
  return (
    <View
      layout={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}
      style={{ background: speakerSoftColor(speaker), cornerRadius: size / 2 }}
    >
      <Text fontSize={size * 0.4} fontWeight="bold" color={speakerColor(speaker)}>
        {`S${speaker + 1}`}
      </Text>
    </View>
  )
}
