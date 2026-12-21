/** Authored industrial facade coordinates and their defaults. */

import { CLADDING_KINDS, type FacadeAppearance } from '../facade/facade-appearance.ts';

/** Menus for the industrial grammar's discrete design choices. */
export const INDUSTRIAL_OPTIONS = Object.freeze({
	cladding: CLADDING_KINDS,
	palette: Object.freeze(['ruhr', 'concrete', 'bauhaus', 'oxide', 'graphite', 'maquette'] as const),
	structure: Object.freeze([
		'flush',
		'pilasters',
		'steel-grid',
		'deep-concrete',
		'diagrid'
	] as const),
	openings: Object.freeze([
		'industrial-grid',
		'curtain-ribbon',
		'vertical-slots',
		'oculus-band',
		'fanlight-arcade',
		'clerestory-strip',
		'blind-bunker'
	] as const),
	zoning: Object.freeze([
		'uniform',
		'plinth-gate',
		'attic-crown',
		'stair-core',
		'grouped-bays'
	] as const),
	glass: Object.freeze(['parallax', 'mixed', 'transparent'] as const),
	truss: Object.freeze(['off', 'belt', 'exoskeleton', 'roof-truss', 'gantry'] as const),
	pipes: Object.freeze(['off', 'single', 'twin', 'triple', 'manifold'] as const),
	shaft: Object.freeze(['off', 'chimney', 'stair', 'twin-silos', 'core'] as const),
	shaftSide: Object.freeze(['left', 'right', 'back'] as const),
	catwalk: Object.freeze(['off', 'lower', 'mid', 'upper'] as const),
	crown: Object.freeze(['auto', 'off', 'lantern'] as const)
});

type Menus = typeof INDUSTRIAL_OPTIONS;
type Choices = { readonly [Key in keyof Menus]: Menus[Key][number] };

/** Complete design stored in `Envelope.params`; floor height belongs to the Envelope. */
export interface IndustrialParams extends FacadeAppearance, Choices {
	readonly cladding: Choices['cladding'];
	readonly palette: Choices['palette'];
	/** Target bay width in meters, in [2.2, 4.5]. */
	readonly bayWidth: number;
	/** Loading entrance canopy switch. */
	readonly canopy: boolean;
	/** Ventilation infill on the highest glazed course. */
	readonly louvers: boolean;
}

/** Inclusive bounds for continuous coordinates. */
export const INDUSTRIAL_RANGES = Object.freeze({ bayWidth: Object.freeze([2.2, 4.5] as const) });

/** Default foundry design. */
export const INDUSTRIAL_DEFAULTS: IndustrialParams = Object.freeze({
	cladding: 'brick',
	palette: 'ruhr',
	structure: 'steel-grid',
	openings: 'industrial-grid',
	zoning: 'plinth-gate',
	glass: 'mixed',
	bayWidth: 2.9,
	truss: 'belt',
	pipes: 'twin',
	shaft: 'chimney',
	shaftSide: 'right',
	catwalk: 'lower',
	canopy: true,
	louvers: false,
	crown: 'auto'
});
