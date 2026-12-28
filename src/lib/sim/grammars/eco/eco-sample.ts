/** Deterministic design sampling: independent choices with proportions that suit each family. */

import { hashSeed, resolveSeed } from '../../seeded-random.ts';
import {
	ECO_BASES,
	ECO_CROWNS,
	ECO_FAMILIES,
	ECO_FIELDS,
	ECO_SYSTEM_PATTERNS,
	ECO_SYSTEMS,
	type EcoFamily,
	type EcoParams,
	type EcoSystem
} from './eco-params.ts';
import { ECO_PRESETS } from './eco-presets.ts';

/** Inclusive interval of a sampled coordinate. */
type Range = readonly [min: number, max: number];

/** Coordinates whose sensible range depends on the construction. */
interface FamilyRanges {
	readonly bay: Range;
	readonly order: Range;
	readonly depth: Range;
	readonly solid: Range;
	readonly activity: Range;
	readonly greenery: Range;
}

/**
 * Samples a complete, valid eco design. System, pattern, field, base and crown roll independently;
 * proportions stay within the ranges of the family and the surface comes from a curated design.
 *
 * @param roll - Unsigned 32-bit integer; equal rolls give equal designs.
 * @throws RangeError for any other value.
 */
export function sampleEco(roll: number): EcoParams {
	if (typeof roll !== 'number') {
		throw new RangeError('Eco roll must be an unsigned 32-bit integer');
	}
	const seed = resolveSeed(roll);
	const rollOf = (key: string, count: number) => hashSeed(seed, 'eco-design', key) % count;
	const pick = <Value>(key: string, values: readonly Value[]) => values[rollOf(key, values.length)];
	const between = (key: string, [min, max]: Range, step = 0.01) => {
		const steps = Math.round((max - min) / step);
		return Number((min + rollOf(key, steps + 1) * step).toFixed(2));
	};
	const system = pick('system', ECO_SYSTEMS);
	const ranges = SAMPLE_RANGES[familyOf(system)];
	const designs: readonly EcoParams[] = Object.values(ECO_PRESETS);
	const related = designs.filter((design) => design.system === system);
	const { finish, tone, glow } = pick('surface', related);
	return {
		system,
		pattern: pick('pattern', ECO_SYSTEM_PATTERNS[system]),
		field: pick('field', ECO_FIELDS),
		bay: between('bay', ranges.bay, 0.1),
		order: between('order', ranges.order, 1),
		depth: between('depth', ranges.depth, 0.05),
		solid: between('solid', ranges.solid),
		activity: between('activity', ranges.activity),
		greenery: between('greenery', ranges.greenery),
		gradient: between('gradient', GRADIENT_RANGE),
		base: pick('base', ECO_BASES),
		crown: pick('crown', ECO_CROWNS),
		azimuth: between('azimuth', AZIMUTH_RANGE, 1),
		finish,
		tone,
		glow
	};
}

const GRADIENT_RANGE: Range = [-0.7, 0.9];
/** Sun between east and west across the south, in degrees. */
const AZIMUTH_RANGE: Range = [100, 260];

const SAMPLE_RANGES: Readonly<Record<EcoFamily, FamilyRanges>> = {
	timber: {
		bay: [3.6, 7.2],
		order: [1, 3],
		depth: [0.7, 1.6],
		solid: [0.4, 0.65],
		activity: [0.2, 0.9],
		greenery: [0.1, 0.8]
	},
	earth: {
		bay: [4, 6.4],
		order: [1, 2],
		depth: [0.7, 1.6],
		solid: [0.55, 0.82],
		activity: [0.2, 0.9],
		greenery: [0, 0.6]
	},
	terrace: {
		bay: [4.2, 7.6],
		order: [1, 3],
		depth: [1.1, 2.2],
		solid: [0.3, 0.6],
		activity: [0.2, 0.8],
		greenery: [0.5, 1]
	},
	solar: {
		bay: [3.6, 6.4],
		order: [1, 3],
		depth: [0.5, 1.3],
		solid: [0.4, 0.7],
		activity: [0.3, 1],
		greenery: [0.1, 0.5]
	},
	kinetic: {
		bay: [3.6, 6],
		order: [1, 2],
		depth: [0.4, 1.2],
		solid: [0.35, 0.65],
		activity: [0.2, 0.9],
		greenery: [0, 0.5]
	},
	exoskeleton: {
		bay: [4.8, 8],
		order: [1, 4],
		depth: [1.2, 2.4],
		solid: [0.3, 0.6],
		activity: [0.4, 0.95],
		greenery: [0.3, 1]
	}
};

function familyOf(system: EcoSystem): EcoFamily {
	const families = Object.keys(ECO_FAMILIES) as EcoFamily[];
	const members = (family: EcoFamily): readonly EcoSystem[] => ECO_FAMILIES[family];
	return families.find((family) => members(family).includes(system)) ?? 'timber';
}
