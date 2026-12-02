import { useMemo, useRef, type ComponentProps, type ReactNode } from 'react'
import {
  AnimationCurve,
  GestureRecognizerState,
  LongPressGestureRecognizer,
  View,
  type StyleProps,
} from 'nitro-ui-renderer'

type LayoutStyleProps = ComponentProps<typeof View>['layout']

interface Props {
  onPress: () => void
  disabled?: boolean
  layout?: LayoutStyleProps
  style?: StyleProps
  children: ReactNode
}

/**
 * A tappable container with a press-in scale, following NitroUI's animation guide:
 * a long-press recognizer with no delay reports both the press and the release.
 */
export function Pressable({ onPress, disabled = false, layout, style, children }: Props) {
  const onPressRef = useRef(onPress)
  onPressRef.current = onPress
  const disabledRef = useRef(disabled)
  disabledRef.current = disabled

  const recognizer = useMemo(() => {
    const press = new LongPressGestureRecognizer()
    press.minimumPressDuration = 0
    press.onLongPress = ({ state }, view) => {
      if (disabledRef.current) return
      let scale: number
      if (state === GestureRecognizerState.Began) {
        scale = 0.97
      } else if (state === GestureRecognizerState.Ended || state === GestureRecognizerState.Cancelled) {
        scale = 1
      } else {
        return
      }
      view.animate(0.12, AnimationCurve.EaseOut, () => view.setScale(scale, scale, scale)).startAnimation()
      if (state === GestureRecognizerState.Ended) onPressRef.current()
    }
    return press
  }, [])

  return (
    <View layout={layout} style={{ ...style, opacity: disabled ? 0.45 : (style?.opacity ?? 1) }} gestureRecognizers={[recognizer]}>
      {children}
    </View>
  )
}
