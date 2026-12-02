import { createStackNavigator, type StackNavigationProp } from 'nitro-ui-navigation'

export type Routes = {
  Home: undefined
  Record: undefined
  Processing: { path: string; durationSeconds: number; title: string }
  Recap: { id: string }
  Models: undefined
  Settings: undefined
}

export type Navigation = StackNavigationProp<Routes>

export const Stack = createStackNavigator<Routes>()
