/** Plans the street trees of all tree slots and packs their branches with parents first. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { SPECIES_CATALOG } from '../../contracts/species-catalog.ts';
import type { TreeSlot } from '../../contracts/surfaces.ts';
import { MIN_AMOUNT } from '../planting-density.ts';
import { streetTreeAt } from './tree-architecture.ts';
import {
	BRANCH_CURVE_STRIDE,
	BRANCH_META_STRIDE,
	type TreeBranch,
	type TreePlan
} from './tree-types.ts';
import { growTree } from './trunk-growth.ts';

/** Branch with its parent index and species in the packed plan. */
interface PlacedBranch {
	readonly branch: TreeBranch;
	readonly parent: number;
	readonly species: number;
}

/** Chords that measure the length of a branch. */
const LENGTH_CHORDS = 6;
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);

/** Grows a tree in every slot. `amount` in [0, 1] sets height, spread and branching. */
export function planTrees(slots: readonly TreeSlot[], amount: number, seed: number): TreePlan {
	const planted = amount > MIN_AMOUNT ? slots : [];
	const habit = {
		height: 5 + amount * 4.4,
		spread: 0.65 + amount * 0.38,
		branching: 0.35 + amount * 0.45
	};
	const placed: PlacedBranch[] = [];
	for (const slot of planted) {
		const name = streetTreeAt(slot.key, seed);
		const species = SPECIES_CATALOG[name].index;
		const first = placed.length;
		for (const branch of growTree(slot, name, habit, seed)) {
			placed.push({ branch, species, parent: branch.parent < 0 ? -1 : first + branch.parent });
		}
	}
	return packBranches(placed, planted.length);
}

function packBranches(placed: readonly PlacedBranch[], treeCount: number): TreePlan {
	const branchCount = placed.length;
	const curves = new Float32Array(branchCount * BRANCH_CURVE_STRIDE);
	const meta = new Float32Array(branchCount * BRANCH_META_STRIDE);
	const depthCounts: [number, number, number] = [0, 0, 0];
	placed.forEach(({ branch }, i) => {
		depthCounts[branch.depth]++;
		curves.set(curveRows(branch), i * BRANCH_CURVE_STRIDE);
		meta.set(metaRows(branch), i * BRANCH_META_STRIDE);
	});
	return Object.freeze({
		...{ treeCount, branchCount, depthCounts, curves, meta },
		parents: Int32Array.from(placed, ({ parent }) => parent),
		parentStations: Float32Array.from(placed, ({ branch }) => branch.parentStation),
		species: Uint8Array.from(placed, ({ species }) => species)
	});
}

function curveRows({ curve, baseRadius, tipRadius, birth, tip }: TreeBranch): number[] {
	return [
		...[...curve.v0, baseRadius],
		...[...curve.v1, tipRadius],
		...[...curve.v2, birth],
		...[...curve.v3, tip]
	];
}

function metaRows({ curve, depth, padRadius, phase }: TreeBranch): number[] {
	curve.arcLengthDivisions = LENGTH_CHORDS;
	const chord = new Vector3().subVectors(curve.v3, curve.v0).normalize();
	const axis = new Vector3().crossVectors(chord, Math.abs(chord.y) < 0.86 ? UP : SIDE).normalize();
	return [...axis, depth, padRadius, Math.max(0.2, curve.getLength()), phase, depth];
}
