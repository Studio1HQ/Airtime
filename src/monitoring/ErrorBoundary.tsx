import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { colors } from '../theme'
import { measure } from './measure'

interface Props {
  /** Names the area of the app, attached to the error in Measure. */
  area: string
  children: ReactNode
}

interface State {
  failed: boolean
}

/**
 * NitroUI has no global handler for uncaught JavaScript errors, so render errors are caught
 * here and reported to Measure as handled errors with the component stack.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    measure.error(error, {
      area: this.props.area,
      component_stack: (info.componentStack ?? '').trim().slice(0, 256),
    })
  }

  render() {
    if (this.state.failed === false) return this.props.children
    return (
      <View layout={{ flex: 1, justifyContent: 'center', padding: 32 }}>
        <Text fontSize={20} fontWeight="semibold" color={colors.text}>
          Something went wrong
        </Text>
        <Text color={colors.textMuted} layout={{ marginTop: 8 }}>
          The error was reported. Go back and try again.
        </Text>
      </View>
    )
  }
}
