/** Entry point for the Tube facade grammar, its material contract and public inputs. */

export type { TubePlan } from './plan/tube-plan.ts';
export { tube } from './tube-grammar.ts';
export {
	TUBE_DEFAULTS,
	TUBE_PALETTES,
	type TubePalette,
	type TubeParams,
	tubeDesign
} from './tube-params.ts';
export type { TubePresetName } from './tube-presets.ts';
export {
	roleOf,
	TUBE_COLOR,
	TUBE_SURFACE,
	TUBE_SURFACE_LAYER,
	type TubeLayer
} from './tube-surfaces.ts';
