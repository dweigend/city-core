/** Grows one tree: trunks first, then limbs, then twigs (A6). */

import { CubicBezierCurve3 } from 'three/src/extras/curves/CubicBezierCurve3.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { hashSeed, rng } from '../../../seeded-random.ts';
import type { TreeSlot } from '../../contracts/surfaces.ts';
import { growLimbs, growTwigs } from './crown-growth.ts';
import { type StreetTree, TREE_ARCHITECTURES, type TreeArchitecture } from './tree-architecture.ts';
import type { TreeBranch, TreeHabit } from './tree-types.ts';

/** Shared state while one tree grows. */
export interface TreeSprout {
	readonly slot: TreeSlot;
	readonly form: TreeArchitecture;
	/** Final height in meters. */
	readonly height: number;
	readonly spread: number;
	readonly branching: number;
	readonly random: () => number;
}

const TAU = Math.PI * 2;
/** Horizontal shift of the crown per unit of slot lean, as a share of the height. */
const LEAN = 0.18;

/** Grows a tree and returns its branches with parents first. */
export function growTree(
	slot: TreeSlot,
	species: StreetTree,
	habit: TreeHabit,
	seed: number
): TreeBranch[] {
	const random = rng(hashSeed(seed, `tree-${species}`, slot.key));
	const vary = (value: number) => value * slot.scale * (0.94 + random() * 0.12);
	const sprout: TreeSprout = {
		...{ slot, form: TREE_ARCHITECTURES[species] },
		height: vary(habit.height),
		spread: vary(habit.spread),
		...{ branching: habit.branching, random }
	};
	const trunks = growTrunks(sprout);
	const limbs = growLimbs(sprout, trunks);
	return [...trunks, ...limbs, ...growTwigs(sprout, limbs, trunks.length)];
}

function growTrunks(sprout: TreeSprout): TreeBranch[] {
	const { slot, form, height, random } = sprout;
	const { stems } = form;
	const yaw = random() * TAU;
	return Array.from({ length: stems }, (_, i) => {
		const angle = yaw + (i / stems) * TAU + (random() - 0.5) * 0.35;
		const splay = stems > 1 ? 0.16 + random() * 0.1 : 0;
		const trunkHeight = height * form.trunkShare * (stems > 1 ? 0.84 + (i / (stems - 1)) * 0.2 : 1);
		const outward = new Vector3(Math.cos(angle), 0, Math.sin(angle));
		const root = new Vector3(...slot.position).addScaledVector(outward, splay);
		const curve = trunkCurve(sprout, root, outward, trunkHeight);
		const baseRadius = height * form.girth * (0.94 + random() * 0.12);
		return {
			curve,
			baseRadius,
			tipRadius: baseRadius * (stems > 1 ? 0.28 : 0.36),
			...{ depth: 0, parent: -1, parentStation: 0, birth: 0, tip: 0.36, padRadius: 0 },
			phase: random()
		};
	});
}

/** An S-shaped trunk that leans with its slot; several trunks also splay apart. */
function trunkCurve(
	{ slot, form, height, random }: TreeSprout,
	root: Vector3,
	outward: Vector3,
	trunkHeight: number
): CubicBezierCurve3 {
	const angle = random() * TAU;
	const amount = form.crook * (0.42 + 0.72 * form.wildness) * trunkHeight * 0.18;
	const crook = new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(amount);
	const lean = new Vector3(slot.lean[0], 0, slot.lean[1])
		.multiplyScalar(height * LEAN)
		.addScaledVector(outward, form.stems > 1 ? trunkHeight * 0.16 : 0);
	const at = (rise: number, bend: number, shift: number) =>
		new Vector3(0, trunkHeight * rise, 0)
			.add(root)
			.addScaledVector(crook, bend)
			.addScaledVector(lean, shift);
	return new CubicBezierCurve3(root, at(0.34, 1, 0.25), at(0.68, -0.45, 0.68), at(1, 0.25, 1));
}
