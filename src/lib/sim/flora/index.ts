/** Public barrel of the headless `Flora` node, its plan and its plant physics. */

export type { LayerGrowth } from './ecology/timeline.ts';
export { Flora } from './flora.ts';
export type { FloraInputs, FloraJSON, FloraOptions } from './flora-options.ts';
export { floraParameters } from './flora-parameters.ts';
export type { FloraPlan, FloraRevisions } from './flora-plan.ts';
export type { FloraStats } from './flora-stats.ts';
export { ElasticWindSim } from './physics/elastic-wind.ts';
export { PioneerWindSim } from './physics/pioneer-wind.ts';
export { TreeMotionSim } from './physics/tree-motion.ts';
export { type WindField, type WindInput, windField } from './physics/wind-field.ts';
export { XpbdCpuSolver } from './physics/xpbd-solver.ts';
