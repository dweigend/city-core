/** Branching architecture of the street tree species. */

import { hashSeed } from '../../../seeded-random.ts';

/** Proportions that make a species recognizable by its silhouette. */
export interface TreeArchitecture {
	/** Trunks from one root. */
	readonly stems: number;
	/** Trunk radius as a share of the tree height. */
	readonly girth: number;
	/** Trunk height as a share of the tree height. */
	readonly trunkShare: number;
	/** Bend of the trunk in [0, 1]. */
	readonly crook: number;
	/** Rise of the limbs in radians. */
	readonly limbPitch: number;
	/** Hang of the twigs in [0, 1]. */
	readonly droop: number;
	/** Shift of the limbs toward the crown top in [0, 1]. */
	readonly topBias: number;
	readonly padScale: number;
	/** Irregularity in [0, 1]. */
	readonly wildness: number;
}

/** Species that grow in tree pits. */
export type StreetTree = 'stadt-linde' | 'birke';

/** Architecture by species. */
export const TREE_ARCHITECTURES: Readonly<Record<StreetTree, TreeArchitecture>> = {
	'stadt-linde': {
		stems: 1,
		girth: 0.036,
		trunkShare: 0.68,
		crook: 0.16,
		limbPitch: 0.58,
		droop: 0.08,
		topBias: 0.15,
		padScale: 1.05,
		wildness: 0.32
	},
	birke: {
		stems: 3,
		girth: 0.019,
		trunkShare: 0.76,
		crook: 0.28,
		limbPitch: 0.72,
		droop: 0.42,
		topBias: 0.2,
		padScale: 0.88,
		wildness: 0.44
	}
};

/** Picks a species for a tree slot. Two of three street trees are lindens. */
export function streetTreeAt(slotKey: string, seed: number): StreetTree {
	return hashSeed(seed, 'tree-species', slotKey) % 3 === 0 ? 'birke' : 'stadt-linde';
}
