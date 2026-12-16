/** Validates metric network inputs and snapshots local street edits by stable address. */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import { validateNumber } from '../value-validation.ts';

/** Citywide planning parameters. All lengths are in meters. */
export interface PathsInputs {
	/** Nominal quiet lane width, positive. */
	readonly laneWidth: number;
	/** Full-demand target, at least laneWidth. */
	readonly maxWidth: number;
	/** Positive one-sided bank reservation. */
	readonly quayWidth: number;
	/** Demand-scaled corner cut, zero or greater. */
	readonly plazaRadius: number;
	/** Width of the central bridge slab in (0, 6]. */
	readonly bridgeWidth: number;
	/** Maximum central span excluding both ramps. Zero disables bridges. */
	readonly bridgeSpan: number;
	/** Required inscribed diameter of each buildable piece, positive. */
	readonly minWidth: number;
	/** Maximum rise per horizontal meter for walks, decks and ramps, zero or greater. */
	readonly maxGrade: number;
	/** Positive ratio of walking distance to span above which a shortcut is useful. */
	readonly detourThreshold: number;
	/** Merge budget in multiples of the mean parcel area. Zero keeps all lanes. */
	readonly superblock: number;
	/** Maximum difference between opposite shares of a street, in [0, 1]. */
	readonly asymmetry: number;
}

/** Replaces the width of just the selected streets, preserving all other reservations. */
export interface PathScope {
	/** Street keys. Missing keys remain dormant. */
	readonly edges: readonly string[];
	/** Absolute public width in meters, positive. */
	readonly width: number;
}

/** Constructor and patch inputs for automatic pedestrian planning. */
export type PathsOptions = CityNodeOptions &
	Partial<PathsInputs> & {
		/** Replace the whole scope, or pass undefined to clear it. */
		readonly scope?: PathScope;
	};

/** Authored path settings, omitting defaults, graph data and caches. */
export type PathsJSON = CityNodeJSON & PathsOptions & { readonly kind: 'Paths' };

export const defaults: PathsInputs = Object.freeze({
	laneWidth: 3.2,
	maxWidth: 10,
	quayWidth: 7,
	plazaRadius: 9,
	bridgeWidth: 4,
	bridgeSpan: 60,
	minWidth: 4,
	maxGrade: 0.08,
	detourThreshold: 2.5,
	superblock: 3,
	asymmetry: 0.36
});

const zeroAllowed = new Set(['plazaRadius', 'bridgeSpan', 'maxGrade', 'superblock', 'asymmetry']);

/** Returns the previous inputs on equivalent edits so downstream caches stay valid. */
export function readPaths(options: PathsOptions, previous: PathsInputs = defaults): PathsInputs {
	const next = { ...previous };
	let changed = false;
	for (const key of Reflect.ownKeys(options)) {
		if (key === 'name' || key === 'scope') continue;
		if (!Object.hasOwn(defaults, key))
			throw new RangeError(`Unknown property Paths.${String(key)}`);
		const field = key as keyof PathsInputs;
		const value = options[field];
		if (value === undefined || value === previous[field]) continue;
		next[field] = validateNumber(field, value, {
			type: 'number',
			min: zeroAllowed.has(field) ? 0 : Number.MIN_VALUE
		});
		changed = true;
	}
	if (next.laneWidth > next.maxWidth) throw new RangeError('maxWidth must be at least laneWidth');
	if (next.bridgeWidth > 6) throw new RangeError('bridgeWidth must be in (0, 6]');
	if (next.asymmetry > 1) throw new RangeError('asymmetry must be in [0, 1]');
	return changed ? Object.freeze(next) : previous;
}

/** Treats the edge list as a set. Retains the first authored order on equal patches. */
export function readScope(options: PathsOptions, previous?: PathScope): PathScope | undefined {
	if (!Object.hasOwn(options, 'scope')) return previous;
	const { scope } = options;
	if (scope === undefined) return;
	if (!scope || typeof scope !== 'object' || Array.isArray(scope) || !Array.isArray(scope.edges))
		throw new RangeError('scope requires an array of edges and a positive width');
	if (Reflect.ownKeys(scope).some((key) => key !== 'edges' && key !== 'width'))
		throw new RangeError('scope accepts only edges and width');
	const width = validateNumber('scope.width', scope.width, {
		type: 'number',
		min: Number.MIN_VALUE
	});
	const keys = new Set(scope.edges);
	if (!keys.size) return;
	if (
		previous?.width === width &&
		previous.edges.length === keys.size &&
		previous.edges.every((key) => keys.has(key))
	)
		return previous;
	const edges = Array.from(keys);
	if (edges.some((key) => typeof key !== 'string' || !key))
		throw new RangeError('scope.edges must contain nonempty street keys');
	return Object.freeze({ width, edges: Object.freeze(edges) });
}
