/** Defines the finite terrain window and validates structural edits before publication. */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import { isPlainRecord, validateNumber, validatePatch } from '../value-validation.ts';

const riverPatterns = ['auto', 'meander', 'bend', 'braided', 'straight'] as const;

/** A guide and channel preset, or a stable selection by seed and relief. */
export type RiverPattern = (typeof riverPatterns)[number];

export interface TerrainInputs {
	/** Window side in meters, centered on the origin, in [1, 100000]. */
	readonly size: number;
	/** Vertex pitch in meters, at least 0.1, with at most 1024 cells per side. */
	readonly spacing: number;
	/** Valley and mountain height scale in meters, in [0, 10000]. */
	readonly relief: number;
	/** Cross-section blend from ramp to benches in [0, 1]. */
	readonly terraces: number;
	/** Rock detail and bank distortion in [0, 1]. */
	readonly roughness: number;
	/** Relative discharge in [0, 1]. Zero leaves the channel uncut. */
	readonly runoff: number;
	/** Bend strength in [0, 1], scaled by the selected guide. */
	readonly sinuosity: number;
	/** River form. 'auto' selects by seed and relief independently of the window. */
	readonly riverPattern: RiverPattern;
	/** Migration speed fraction in [0, 1]. Zero keeps the channel fixed. */
	readonly mobility: number;
	/** Coastal water level in meters, in [-10000, 10000], or null for no sea. */
	readonly sea: number | null;
}

export type TerrainOptions = CityNodeOptions &
	Partial<TerrainInputs> & {
		/**
		 * Unsigned 32-bit seed, kept when a scene adopts the terrain. 'random' resolves once. Omitted,
		 * the seed derives from the parent.
		 */
		readonly seed?: number | 'random';
	};

export interface TerrainJSON extends CityNodeJSON, Partial<TerrainInputs> {
	/** Registered scene graph kind. */
	readonly kind: 'Terrain';
	/** Resolved explicit seed before the variation is applied. Omitted when derived. */
	readonly seed?: number;
}

interface TerrainEdit extends CityNodeOptions {
	/** Validated parameters including unchanged values. */
	readonly inputs: TerrainInputs;
	/** New explicit seed when supplied. */
	readonly seed?: number;
}

/** Level zero starts dry and level. Lengths are in world meters. */
export const defaults: TerrainInputs = Object.freeze({
	size: 256,
	spacing: 2,
	relief: 0,
	terraces: 0,
	roughness: 0.55,
	runoff: 0,
	sinuosity: 0,
	riverPattern: 'auto',
	mobility: 0,
	sea: null
});

export const terrainKind = 'Terrain';

/** Checks the complete window budget even when only one dimension changed. */
export function terrainEdit(
	patch: TerrainOptions,
	previous: TerrainInputs = defaults
): TerrainEdit {
	if (!isPlainRecord(patch)) throw new RangeError('Terrain options must be a plain object');
	const { sea = previous.sea, riverPattern = previous.riverPattern, ...fields } = patch;
	if (!riverPatterns.includes(riverPattern)) {
		throw new RangeError(`riverPattern must be one of ${riverPatterns.join(', ')}`);
	}
	if (sea !== null) validateNumber('sea', sea, seaRule);
	const checked = validatePatch(fields, rules, terrainKind) as TerrainOptions & {
		readonly seed?: number;
	};
	const { name, seed, ...changes } = checked;
	const inputs = { ...previous, ...changes, riverPattern, sea };
	if (inputs.size / inputs.spacing > maxCells) {
		throw new RangeError(`size / spacing must be at most ${maxCells}`);
	}
	return { name, seed, inputs };
}

/** Bounds the number of detached nodes allocated by one variants call. */
export function variantCount(count: number): number {
	return validateNumber('count', count, variantRule);
}

/** Raster cells per edge and alternatives per call. */
const maxCells = 1024;
const variantRule = { type: 'number', integer: true, min: 0, max: 10000 } as const;

/** Dimensional bounds in meters. The shared fraction is unitless. */
const seaRule = { type: 'number', min: -10000, max: 10000 } as const;
const fraction = { type: 'number', min: 0, max: 1 } as const;
const rules = {
	name: { type: 'string' },
	seed: { type: 'seed' },
	size: { type: 'number', min: 1, max: 100000 },
	spacing: { type: 'number', min: 0.1 },
	relief: { type: 'number', min: 0, max: 10000 },
	roughness: fraction,
	terraces: fraction,
	runoff: fraction,
	sinuosity: fraction,
	mobility: fraction
} as const;
