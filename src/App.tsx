import { useEffect } from 'react'
import { NavigationContainer } from 'nitro-ui-navigation'
import { HomeScreen } from './app/HomeScreen'
import { ModelsScreen } from './app/ModelsScreen'
import { ProcessingScreen } from './app/ProcessingScreen'
import { RecapScreen } from './app/RecapScreen'
import { RecordScreen } from './app/RecordScreen'
import { Stack } from './app/routes'
import { SettingsScreen } from './app/SettingsScreen'
import { ACTIVE_POLICY } from './config'
import { isReady } from './features/models/modelManager'
import { preloadModels } from './features/pipeline/runPipeline'
import { allBundles } from './features/models/registry'
import { ErrorBoundary } from './monitoring/ErrorBoundary'
import { measure } from './monitoring/measure'
import { modelStore, pipelineDeps } from './services'

/** iOS screen views are not recorded automatically, so the navigator reports each one. */
function trackScreen(state: { index: number; routes: { name: string }[] } | undefined) {
  const route = state?.routes[state.index]
  if (route !== undefined) measure.screen(route.name)
}

export function App() {
  useEffect(() => {
    if (ACTIVE_POLICY.preloadModelsAtLaunch === false) return
    const bundles = allBundles
    if (isReady(modelStore, bundles) === false) return
    preloadModels(pipelineDeps).catch((error) => measure.error(error, { stage: 'models_preload' }))
  }, [])

  return (
    <NavigationContainer
      onReady={() => measure.screen('Home')}
      onStateChange={(state) => trackScreen(state as Parameters<typeof trackScreen>[0])}
    >
      <Stack.Navigator
        initialRouteName="Home"
        screenLayout={({ children, route }) => <ErrorBoundary area={route.name}>{children}</ErrorBoundary>}
      >
        <Stack.Screen name="Home" component={HomeScreen} options={{ title: 'Airtime', headerShown: false }} />
        <Stack.Screen name="Record" component={RecordScreen} options={{ title: 'Record' }} />
        <Stack.Screen name="Processing" component={ProcessingScreen} options={{ title: '' }} />
        <Stack.Screen name="Recap" component={RecapScreen} options={{ title: '' }} />
        <Stack.Screen name="Models" component={ModelsScreen} options={{ title: 'Models' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
      </Stack.Navigator>
    </NavigationContainer>
  )
}
