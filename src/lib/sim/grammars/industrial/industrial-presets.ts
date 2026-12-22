/** Curated industrial designs and deterministic design sampling (A6). */

import { hashSeed, resolveSeed } from '../../seeded-random.ts';
import { freezePresets } from '../facade/facade-schema.ts';
import {
	INDUSTRIAL_DEFAULTS,
	INDUSTRIAL_OPTIONS,
	type IndustrialParams
} from './industrial-params.ts';
import { INDUSTRIAL_SCHEMA } from './industrial-schema.ts';

const STANDBY = {
	truss: 'off',
	pipes: 'off',
	shaft: 'off',
	catwalk: 'off',
	crown: 'off',
	canopy: false,
	louvers: false
} as const;
const HEROES = ['truss', 'pipes', 'shaft', 'catwalk', 'crown'] as const;

/** Six complete designs with a distinct envelope treatment and authored component modes. */
export const INDUSTRIAL_PRESETS = freezePresets({
	'ruhr-foundry': INDUSTRIAL_DEFAULTS,
	'concrete-bunker': preset({
		cladding: 'concrete',
		palette: 'concrete',
		structure: 'deep-concrete',
		openings: 'blind-bunker',
		zoning: 'stair-core',
		glass: 'parallax',
		bayWidth: 4.2,
		shaft: 'core',
		louvers: true
	}),
	'bauhaus-hall': preset({
		cladding: 'plaster',
		palette: 'bauhaus',
		structure: 'flush',
		openings: 'curtain-ribbon',
		zoning: 'uniform',
		glass: 'transparent',
		bayWidth: 3.6,
		truss: 'roof-truss',
		canopy: true
	}),
	'oxide-works': preset({
		cladding: 'corrugated',
		palette: 'oxide',
		structure: 'pilasters',
		openings: 'fanlight-arcade',
		zoning: 'grouped-bays',
		glass: 'parallax',
		bayWidth: 3.2,
		pipes: 'manifold',
		shaftSide: 'back'
	}),
	'graphite-plant': preset({
		cladding: 'steel-panel',
		palette: 'graphite',
		structure: 'diagrid',
		openings: 'vertical-slots',
		zoning: 'attic-crown',
		glass: 'mixed',
		bayWidth: 2.7,
		truss: 'exoskeleton',
		louvers: true
	}),
	'maquette-dome': preset({
		cladding: 'plaster',
		palette: 'maquette',
		structure: 'pilasters',
		openings: 'oculus-band',
		zoning: 'attic-crown',
		glass: 'transparent',
		bayWidth: 2.5,
		crown: 'lantern'
	})
});

/** Key of a curated industrial design. */
export type IndustrialPresetName = keyof typeof INDUSTRIAL_PRESETS;

/** Rolls one prominent component and up to two quiet extras as explicit design coordinates. */
export function sampleIndustrial(roll: number): IndustrialParams {
	if (typeof roll !== 'number')
		throw new RangeError('Industrial roll must be an unsigned 32-bit integer');
	const seed = resolveSeed(roll);
	const pick = <T>(key: string, values: readonly T[]): T =>
		values[hashSeed(seed, 'industrial-design', key) % values.length];
	const hero = pick('hero', HEROES);
	const [min, max] = INDUSTRIAL_SCHEMA.parameters.bayWidth.range;
	const widthSteps = Math.round((max - min) * 10) + 1;
	return {
		...STANDBY,
		cladding: pick('cladding', INDUSTRIAL_OPTIONS.cladding),
		palette: pick('palette', INDUSTRIAL_OPTIONS.palette),
		structure: pick('structure', INDUSTRIAL_OPTIONS.structure),
		openings: pick('openings', INDUSTRIAL_OPTIONS.openings.slice(0, -1)),
		zoning: pick('zoning', INDUSTRIAL_OPTIONS.zoning),
		glass: pick('glass', INDUSTRIAL_OPTIONS.glass),
		bayWidth: (min * 10 + (hashSeed(seed, 'industrial-design', 'bayWidth') % widthSteps)) / 10,
		shaftSide: pick('shaftSide', INDUSTRIAL_OPTIONS.shaftSide),
		[hero]: pick(
			hero,
			INDUSTRIAL_OPTIONS[hero].filter((mode) => mode !== 'off')
		),
		canopy: pick('canopy', [true, false]),
		louvers: pick('louvers', [true, false, false]),
		detailLevel: 1
	};
}

function preset(patch: Partial<IndustrialParams>): IndustrialParams {
	return { ...INDUSTRIAL_DEFAULTS, ...STANDBY, ...patch };
}
