import { productionReady, type PipelinePolicy } from './features/pipeline/policy'

/**
 * The pipeline behavior this build ships with. Set it to `firstRelease` to reproduce 1.0;
 * see docs/measure-scenarios.md.
 */
export const ACTIVE_POLICY: PipelinePolicy = productionReady
