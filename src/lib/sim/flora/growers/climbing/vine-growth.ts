/** Grows runners, side shoots and tendrils on one wall (A6). */

import { clamp } from 'three/src/math/MathUtils.js';
import { hashSeed, rng } from '../../../seeded-random.ts';
import { nearestOpening } from '../../contracts/opening-distance.ts';
import type { WallSurface } from '../../contracts/surfaces.ts';
import type { ClimbHabit, GrownVine } from './climb-types.ts';
import { STEP_LENGTH, unit, type VineStart, VineTracer } from './vine-tracer.ts';

/** Most vines on one wall. The limit is local, so neighbors never change each other. */
const MAX_VINES = 480;
/** Vines with fewer points are stubs. */
const MIN_POINTS = 4;
const ROOT_HEIGHT = 0.06;
const ROOT_GAP = 0.12;
/** Branching from which shoots and tendrils appear. */
const MIN_BRANCHING = [0, 0.05, 0.32] as const;

/** Grows all vines of a wall, parents before their branches. */
export function growVines(wall: WallSurface, habit: ClimbHabit, seed: number): GrownVine[] {
	const random = rng(hashSeed(seed, 'climb-wall', wall.key));
	const tracer = new VineTracer(wall, habit, random);
	const runners = rootStarts(wall, habit, tracer, random)
		.map((start) => tracer.trace(start))
		.filter(isGrown);
	const shoots = growForks(runners, 1, habit, tracer, random, MAX_VINES - runners.length);
	const room = MAX_VINES - runners.length - shoots.length;
	return [...runners, ...shoots, ...growForks(shoots, 2, habit, tracer, random, room)];
}

function rootStarts(
	wall: WallSurface,
	{ density, spread }: ClimbHabit,
	tracer: VineTracer,
	random: () => number
): VineStart[] {
	const count = Math.max(4, Math.round(wall.width * (0.85 + density * 2.2)));
	return Array.from({ length: Math.min(MAX_VINES, count) }, (_, i): VineStart[] => {
		const [u, v] = tracer.toMasonry(rootPosition(wall, i, count, spread, random), ROOT_HEIGHT);
		if (nearestOpening(wall.openings, u, v, ROOT_GAP).distance < ROOT_GAP) return [];
		const tilt = (random() * 2 - 1) * (0.2 + spread * 0.55);
		const reach = wall.height * (0.58 + random() * 0.58);
		const steps = Math.max(10, Math.round((reach / STEP_LENGTH) * (1 + spread * 0.35)));
		const start = { u, v, heading: [tilt, 1], steps, depth: 0, rootU: u } as const;
		return [{ ...start, birth: random() * 0.14, phase: random() }];
	}).flat();
}

/** Most roots stand at a trellis, all others spread evenly. */
function rootPosition(
	{ guides, width }: WallSurface,
	index: number,
	count: number,
	spread: number,
	random: () => number
): number {
	if (guides.length > 0 && random() < 0.85 - spread * 0.45) {
		return guides[index % guides.length] + (random() - 0.5) * (0.2 + spread * 0.9);
	}
	return clamp(((index + 0.2 + random() * 0.6) / count) * width, 0.2, width - 0.2);
}

function growForks(
	parents: readonly GrownVine[],
	depth: 1 | 2,
	habit: ClimbHabit,
	tracer: VineTracer,
	random: () => number,
	budget: number
): GrownVine[] {
	const { branching } = habit;
	if (branching < MIN_BRANCHING[depth]) return [];
	const vines: GrownVine[] = [];
	const forks = depth === 1 ? 1 + branching * 3.4 : branching * 1.9;
	for (const parent of parents) {
		const count = Math.floor(forks) + (random() < forks % 1 ? 1 : 0);
		for (let i = 0; i < count && vines.length < budget; i++) {
			const vine = tracer.trace(forkStart(parent, depth, i, habit, random));
			vines.push(...[vine].filter(isGrown));
		}
	}
	return vines;
}

function forkStart(
	{ points, birth, tip, rootU }: GrownVine,
	depth: 1 | 2,
	index: number,
	{ spread }: ClimbHabit,
	random: () => number
): VineStart {
	const share = 0.14 + random() * 0.72;
	const at = clamp(Math.floor(share * points.length), 1, points.length - 2);
	const { u, v } = points[at];
	const [alongU, alongV] = unit(points[at + 1].u - u, points[at + 1].v - v);
	const angle = (index % 2 === 0 ? 1 : -1) * (0.55 + random() * 0.62);
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const steps = depth === 1 ? 7 + random() * (10 + spread * 10) : 4 + random() * 7;
	return {
		...{ u, v, depth, rootU },
		heading: [alongU * cos - alongV * sin, Math.max(-0.25, alongU * sin + alongV * cos)],
		steps: Math.round(steps),
		birth: birth + ((tip - birth) * at) / (points.length - 1),
		phase: random()
	};
}

function isGrown({ points }: GrownVine): boolean {
	return points.length >= MIN_POINTS;
}
