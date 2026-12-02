import { productionReady, type PipelinePolicy } from './features/pipeline/policy'

/**
 * The pipeline behavior this build ships with. Tag `v1.0` used `firstRelease`;
 * 1.1 switched to `productionReady` after Measure showed where 1.0 broke.
 */
export const ACTIVE_POLICY: PipelinePolicy = productionReady
