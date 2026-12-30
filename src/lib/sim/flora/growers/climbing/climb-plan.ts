/** Plans the climbing vines of all walls and resamples them into packed strands. */

import { clamp, lerp } from 'three/src/math/MathUtils.js';
import type { Cohort } from '../../contracts/cohort.ts';
import { surfaceToWorld, type WallSurface } from '../../contracts/surfaces.ts';
import { lushness, MIN_AMOUNT } from '../planting-density.ts';
import { type ClimbStand, climbStands } from './climb-stands.ts';
import {
	CLIMB_META_STRIDE,
	CLIMB_NODES,
	type ClimbHabit,
	type ClimbPlan,
	type GrownVine,
	type VinePoint
} from './climb-types.ts';
import { growVines } from './vine-growth.ts';

interface PlacedVine extends ClimbStand {
	readonly wall: WallSurface;
	readonly vine: GrownVine;
}

/** Distance of the stems off the wall frame in meters. */
const STEM_LIFT = 0.025;

/** Grows climbers on every wall. `amount` in [0, 1] sets sprawl, branching and density. */
export function planClimbing(
	walls: readonly WallSurface[],
	cohorts: readonly Cohort[],
	amount: number,
	seed: number
): ClimbPlan {
	const habit = habitOf(lushness(amount));
	const byWall = Map.groupBy(cohorts, ({ surfaceKey }) => surfaceKey);
	const vines = (amount > MIN_AMOUNT ? walls : []).flatMap((wall): PlacedVine[] => {
		const standAt = climbStands(wall, byWall.get(wall.key) ?? [], seed);
		return growVines(wall, habit, seed).map((vine) => ({ wall, vine, ...standAt(vine.rootU) }));
	});
	const nodes = new Float32Array(vines.length * CLIMB_NODES * 4);
	const meta = new Float32Array(vines.length * CLIMB_META_STRIDE);
	const depthCounts: [number, number, number] = [0, 0, 0];
	vines.forEach((placed, i) => {
		depthCounts[placed.vine.depth]++;
		const length = writeNodes(placed, nodes, i * CLIMB_NODES * 4);
		writeMeta(placed, length, meta, i * CLIMB_META_STRIDE);
	});
	const species = Uint8Array.from(vines, (placed) => placed.species);
	return Object.freeze({ strandCount: vines.length, nodes, meta, species, depthCounts });
}

function habitOf(lush: number): ClimbHabit {
	return {
		spread: 0.32 + lush * 0.48,
		branching: 0.38 + lush * 0.46,
		density: 0.2 + lush * 0.72
	};
}

/** Writes nodes at even distances along the vine and returns its length in meters. */
function writeNodes({ wall, vine }: PlacedVine, nodes: Float32Array, offset: number): number {
	const { points } = vine;
	const stations = [0];
	for (let i = 1; i < points.length; i++) {
		const step = Math.hypot(points[i].u - points[i - 1].u, points[i].v - points[i - 1].v);
		stations.push(stations[i - 1] + step);
	}
	const length = Math.max(0.25, stations[points.length - 1]);
	let segment = 0;
	for (let node = 0; node < CLIMB_NODES; node++) {
		const at = (node / (CLIMB_NODES - 1)) * length;
		while (segment < points.length - 2 && stations[segment + 1] < at) segment++;
		const span = Math.max(1e-5, stations[segment + 1] - stations[segment]);
		const t = clamp((at - stations[segment]) / span, 0, 1);
		const { u, v, relief } = between(points[segment], points[segment + 1], t);
		nodes.set([...surfaceToWorld(wall, u, v, STEM_LIFT), relief], offset + node * 4);
	}
	return length;
}

/** A stand that arrives late has less clock time left, so all its vines grow faster. */
function writeMeta(
	{ wall, vine, arrival }: PlacedVine,
	length: number,
	meta: Float32Array,
	offset: number
): void {
	const [birth, tip] = [vine.birth, vine.tip].map((clock) => arrival + clock * (1 - arrival));
	meta.set([...wall.w, length, ...wall.u, vine.phase, birth, tip, vine.depth, 0], offset);
}

function between(a: VinePoint, b: VinePoint, t: number): VinePoint {
	return { u: lerp(a.u, b.u, t), v: lerp(a.v, b.v, t), relief: lerp(a.relief, b.relief, t) };
}
