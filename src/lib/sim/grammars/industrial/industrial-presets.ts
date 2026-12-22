/** Curated industrial designs and deterministic design sampling (A6). */

import { hashSeed, resolveSeed } from '../../seeded-random.ts';
import { freezePresets } from '../facade/facade-schema.ts';
import {
	COMPONENTS_OFF,
	INDUSTRIAL_DEFAULTS,
	type IndustrialParams,
	INDUSTRIAL_OPTIONS as OPTIONS
} from './industrial-params.ts';
import { INDUSTRIAL_SCHEMA } from './industrial-schema.ts';

const HEROES = ['truss', 'pipes', 'shaft', 'catwalk', 'crown'] as const;

/** Six complete designs: materials, wall layout and the components that differ from none. */
export const INDUSTRIAL_PRESETS = freezePresets({
	'ruhr-foundry': INDUSTRIAL_DEFAULTS,
	'concrete-bunker': preset(
		{ cladding: 'concrete', palette: 'concrete', glass: 'parallax' },
		{ structure: 'deep-concrete', openings: 'blind-bunker', zoning: 'stair-core', bayWidth: 4.2 },
		{ shaft: 'core', louvers: true }
	),
	'bauhaus-hall': preset(
		{ cladding: 'plaster', palette: 'bauhaus', glass: 'transparent' },
		{ structure: 'flush', openings: 'curtain-ribbon', zoning: 'uniform', bayWidth: 3.6 },
		{ truss: 'roof-truss', canopy: true }
	),
	'oxide-works': preset(
		{ cladding: 'corrugated', palette: 'oxide', glass: 'parallax' },
		{ structure: 'pilasters', openings: 'fanlight-arcade', zoning: 'grouped-bays', bayWidth: 3.2 },
		{ pipes: 'manifold', shaftSide: 'back' }
	),
	'graphite-plant': preset(
		{ cladding: 'steel-panel', palette: 'graphite', glass: 'mixed' },
		{ structure: 'diagrid', openings: 'vertical-slots', zoning: 'attic-crown', bayWidth: 2.7 },
		{ truss: 'exoskeleton', louvers: true }
	),
	'maquette-dome': preset(
		{ cladding: 'plaster', palette: 'maquette', glass: 'transparent' },
		{ structure: 'pilasters', openings: 'oculus-band', zoning: 'attic-crown', bayWidth: 2.5 },
		{ crown: 'lantern' }
	)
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
	const choose = <Key extends keyof typeof OPTIONS>(key: Key) =>
		pick<(typeof OPTIONS)[Key][number]>(key, OPTIONS[key]);
	const hero = pick('hero', HEROES);
	const modes = OPTIONS[hero].filter((mode) => mode !== 'off');
	const [min, max] = INDUSTRIAL_SCHEMA.parameters.bayWidth.range;
	const widths = Math.round((max - min) * 10) + 1;
	return {
		...COMPONENTS_OFF,
		cladding: choose('cladding'),
		palette: choose('palette'),
		structure: choose('structure'),
		openings: pick('openings', OPTIONS.openings.slice(0, -1)),
		zoning: choose('zoning'),
		glass: choose('glass'),
		bayWidth: (min * 10 + (hashSeed(seed, 'industrial-design', 'bayWidth') % widths)) / 10,
		shaftSide: choose('shaftSide'),
		[hero]: pick(hero, modes),
		canopy: pick('canopy', [true, false]),
		louvers: pick('louvers', [true, false, false]),
		detailLevel: 1
	};
}

function preset(...groups: readonly Partial<IndustrialParams>[]): IndustrialParams {
	return Object.assign({ ...INDUSTRIAL_DEFAULTS, ...COMPONENTS_OFF }, ...groups);
}
