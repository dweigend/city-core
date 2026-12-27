/** Cuts channels along strands and bridges them, so that no channel splits the concrete. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { rng } from '../../../seeded-random.ts';
import { type ModulePlace, repeatModules } from './module-lattice.ts';
import type { ModularPattern } from './pattern-types.ts';

/** Segments of one quarter arc per LOD. */
const ARC_STEPS = [5, 3, 2] as const;
/** Bridge between two ribbons and the widest ribbon, as shares of the module. */
const TRUCHET_BRIDGE = 0.09;
const MAX_RIBBON = 0.32;
/** Spiral of one key in sixths of its module, and the widest channel in the same unit. */
const KEY = [
	[1, 1],
	[5, 1],
	[5, 5],
	[1, 5],
	[1, 3],
	[3, 3]
] as const;
const KEY_LENGTH = 16;
const MAX_CHANNEL = 1.6;

/**
 * Truchet ribbons of seeded quarter arcs. A bridge at every upright module border cuts the ribbons
 * into pairs of arcs, which cannot close a loop around concrete.
 */
export const truchet: ModularPattern = (chart, design, merge) => {
	const bridge = Math.asin(TRUCHET_BRIDGE);
	const share = (1 - design.solid) / (Math.PI / 2 - 2 * bridge);
	const ribbon = Math.min(MAX_RIBBON, share);
	const size = { width: design.bay * merge, height: chart.floor * design.order * merge };
	const steps = ARC_STEPS[chart.lod];
	const side = ([column, row]: ModulePlace) =>
		rng(chart.seed, `truchet/${column}/${row}`)() < 0.5 ? -1 : 1;
	// Both arcs of a module bend around opposite corners: right above means left below.
	const module = ([column, row]: ModulePlace) => {
		const sides = [side([column, row]), -side([column, row + 1])] as const;
		const outline = ribbonOutline(sides, ribbon / 2, Math.PI / 2 - bridge, steps);
		return [outline.map((point) => point.add(new Vector2(0.5, 1)))];
	};
	return repeatModules(chart, size, () => module);
};

/** Meander keys: one square spiral per module, turned over at random. */
export const meander: ModularPattern = (chart, design, merge) => {
	const size = { width: design.bay * merge, height: chart.floor * design.order * merge };
	// Solves width² + length · width = open area, where the first term caps both ends.
	const open = 36 * (1 - design.solid);
	const width = Math.min(MAX_CHANNEL, Math.sqrt((KEY_LENGTH / 2) ** 2 + open) - KEY_LENGTH / 2);
	const module = ([column, row]: ModulePlace) => {
		const draw = rng(chart.seed, `meander/${column}/${row}`);
		const [flipX, flipY] = [draw() < 0.5, draw() < 0.5];
		const path = KEY.map(([x, y]) => new Vector2(flipX ? 6 - x : x, flipY ? 6 - y : y));
		extendEnds(path, width / 2);
		return [channel(path, width / 2).map((point) => point.divideScalar(6))];
	};
	return repeatModules(chart, size, () => module);
};

/**
 * Counterclockwise outline of two quarter arcs that meet upright at the origin. They leave it down
 * and up, toward the given sides, and end after `reach` radians on a radial edge.
 */
function ribbonOutline(
	[lower, upper]: readonly [number, number],
	half: number,
	reach: number,
	steps: number
): Vector2[] {
	const offset = (i: number, across: number) => {
		const angle = (reach * (i - steps)) / steps;
		const side = angle < 0 ? lower : upper;
		const x = (side * (1 - Math.cos(angle))) / 2 + across * Math.cos(angle);
		return new Vector2(x, Math.sin(angle) * (0.5 - across * side));
	};
	const stations = Array.from({ length: 2 * steps + 1 }, (_, i) => i);
	const right = stations.map((i) => offset(i, half));
	return [...right, ...stations.map((i) => offset(i, -half)).reverse()];
}

function extendEnds(path: Vector2[], length: number): void {
	const last = path.length - 1;
	const lead = path[0].clone().sub(path[1]).setLength(length);
	const tail = path[last]
		.clone()
		.sub(path[last - 1])
		.setLength(length);
	path[0].add(lead);
	path[last].add(tail);
}

/** Counterclockwise outline of a path widened by `half` to both sides, with mitred bends. */
function channel(path: readonly Vector2[], half: number): Vector2[] {
	const steps = path.slice(1).map((point, i) => point.clone().sub(path[i]).normalize());
	const sides = path.map((_, i) => {
		const before = steps[Math.max(0, i - 1)];
		const after = steps[Math.min(i, steps.length - 1)];
		const reach = half / (1 + before.dot(after));
		return new Vector2(before.y + after.y, -before.x - after.x).multiplyScalar(reach);
	});
	const right = path.map((point, i) => point.clone().add(sides[i]));
	const left = path.map((point, i) => point.clone().sub(sides[i]));
	return [...right, ...left.reverse()];
}
