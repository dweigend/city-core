/** Authored industrial facade coordinates and their defaults. */

import { CLADDING_KINDS, type FacadeAppearance } from '../facade/facade-appearance.ts';

/** Menus for the industrial grammar's discrete design choices. The schema freezes every menu. */
export const INDUSTRIAL_OPTIONS = Object.freeze({
	cladding: CLADDING_KINDS,
	palette: ['ruhr', 'concrete', 'bauhaus', 'oxide', 'graphite', 'maquette'],
	structure: ['flush', 'pilasters', 'steel-grid', 'deep-concrete', 'diagrid'],
	openings: [
		'industrial-grid',
		'curtain-ribbon',
		'vertical-slots',
		'oculus-band',
		'fanlight-arcade',
		'clerestory-strip',
		'blind-bunker'
	],
	zoning: ['uniform', 'plinth-gate', 'attic-crown', 'stair-core', 'grouped-bays'],
	glass: ['parallax', 'mixed', 'transparent'],
	truss: ['off', 'belt', 'exoskeleton', 'roof-truss', 'gantry'],
	pipes: ['off', 'single', 'twin', 'triple', 'manifold'],
	shaft: ['off', 'chimney', 'stair', 'twin-silos', 'core'],
	shaftSide: ['left', 'right', 'back'],
	catwalk: ['off', 'lower', 'mid', 'upper'],
	crown: ['auto', 'off', 'lantern']
} as const);

type Menus = typeof INDUSTRIAL_OPTIONS;
type Choices = { readonly [Key in keyof Menus]: Menus[Key][number] };

/** Complete design stored in `Envelope.params`; floor height belongs to the Envelope. */
export interface IndustrialParams extends FacadeAppearance, Choices {
	/** Live wall surface family, independent of the structural frame. */
	readonly cladding: Choices['cladding'];
	/** Live color scheme for masonry, metalwork and glazing. */
	readonly palette: Choices['palette'];
	/** Target bay width in meters, in [2.2, 4.5]. */
	readonly bayWidth: number;
	/** Loading entrance canopy switch. */
	readonly canopy: boolean;
	/** Ventilation infill on the highest glazed course. */
	readonly louvers: boolean;
	/** Near-view ornament in [0, 1], reduced in steps below 0.85, 0.6 and 0.35. */
	readonly detailLevel: number;
}

/** Every optional component switched off. */
export const COMPONENTS_OFF = {
	truss: 'off',
	pipes: 'off',
	shaft: 'off',
	catwalk: 'off',
	crown: 'off',
	canopy: false,
	louvers: false
} as const satisfies Partial<IndustrialParams>;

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
	crown: 'auto',
	detailLevel: 1
});
