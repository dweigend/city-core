/** Traces one vine up a wall: it meanders, follows trellises, frames openings and avoids others. */

import { clamp } from 'three/src/math/MathUtils.js';
import type { Vec2 } from '../../../ports.ts';
import { nearestOpening } from '../../contracts/opening-distance.ts';
import type { WallSurface } from '../../contracts/surfaces.ts';
import type { ClimbHabit, GrownVine, VinePoint } from './climb-types.ts';
import { WallOccupancy } from './wall-occupancy.ts';

/** Start state of one runner or branch. */
export interface VineStart {
	readonly u: number;
	readonly v: number;
	/** Growth direction, of any length. */
	readonly heading: Vec2;
	readonly steps: number;
	readonly depth: number;
	readonly birth: number;
	readonly phase: number;
	readonly rootU: number;
}

/** Growth step in meters. */
export const STEP_LENGTH = 0.3;
/** Clear distance in meters to openings and wall edges. */
const OPENING_GAP = 0.22;
const EDGE = { side: 0.14, bottom: 0.04, top: 0.12 } as const;
/** Distance in meters at which vines start to turn away from an opening. */
const OPENING_REACH = 0.75;
/** Shorter steps in meters mean that a vine is stuck. */
const MIN_STEP = 0.08;
/** Clock span that vines of depth 0, 1 and 2 need to reach full length. */
const GROWTH_SPANS = [0.72, 0.28, 0.18] as const;

/** Grows vines on one wall and remembers where they went. */
export class VineTracer {
	private readonly occupancy: WallOccupancy;

	/** `random` returns samples in [0, 1) and advances with every step. */
	constructor(
		private readonly wall: WallSurface,
		private readonly habit: ClimbHabit,
		private readonly random: () => number
	) {
		this.occupancy = new WallOccupancy(wall.width, wall.height);
	}

	/** Grows one vine until it runs out of steps, space or wall. */
	trace(start: VineStart): GrownVine {
		const { depth, steps, birth, phase, rootU } = start;
		const points: VinePoint[] = [{ u: start.u, v: start.v, relief: 0.08 + depth * 0.14 }];
		let heading = unit(start.heading[0], start.heading[1]);
		let { u, v } = start;
		for (let step = 1; step <= steps; step++) {
			heading = this.steer(u, v, heading, step, start);
			const next = this.toMasonry(u + heading[0] * STEP_LENGTH, v + heading[1] * STEP_LENGTH);
			if (Math.hypot(next[0] - u, next[1] - v) < MIN_STEP) break;
			[u, v] = next;
			this.occupancy.stamp(u, v, depth === 0 ? 0.9 : 0.55);
			const arch = (step / steps) ** 1.6 * (0.28 + depth * 0.34);
			points.push({ u, v, relief: Math.min(1, 0.08 + depth * 0.16 + arch) });
			if (v >= this.wall.height - 0.16 && step > 6) break;
		}
		const span = GROWTH_SPANS[depth] * Math.max(0.25, points.length / steps);
		return { points, depth, birth, tip: Math.min(1, birth + span), phase, rootU };
	}

	/** Moves a point inside the wall edges and out of all openings. */
	toMasonry(u: number, v: number): Vec2 {
		let point = this.insideEdges(u, v);
		for (let pass = 0; pass < 2; pass++) {
			const { openings } = this.wall;
			const near = nearestOpening(openings, point[0], point[1], OPENING_GAP);
			const { distance, awayU, awayV } = near;
			if (distance >= OPENING_GAP) break;
			const push = OPENING_GAP - distance;
			point = this.insideEdges(point[0] + awayU * push, point[1] + awayV * push);
		}
		return point;
	}

	private insideEdges(u: number, v: number): Vec2 {
		const { width, height } = this.wall;
		return [clamp(u, EDGE.side, width - EDGE.side), clamp(v, EDGE.bottom, height - EDGE.top)];
	}

	private steer(u: number, v: number, heading: Vec2, step: number, start: VineStart): Vec2 {
		const { spread } = this.habit;
		const isRunner = start.depth === 0;
		const meander = Math.sin(step * 0.58 + start.phase * Math.PI * 2) * (0.22 + spread * 0.6);
		const wander = (this.random() * 2 - 1) * (0.18 + spread * 0.35);
		const lift = isRunner ? 0.95 - spread * 0.45 : 0.42 - spread * 0.22;
		const [freeU, freeV] = this.occupancy.repulsion(u, v);
		const [aroundU, aroundV] = this.openingPush(u, v, heading);
		const guide = isRunner ? this.guidePull(u) * (1 - spread) * 1.25 : 0;
		return unit(
			heading[0] * 0.72 + meander + wander + freeU * (0.45 + spread * 0.6) + guide + aroundU,
			heading[1] * 0.72 + lift + freeV * 0.35 + aroundV
		);
	}

	/** Pushes a vine away from an opening and along its frame. */
	private openingPush(u: number, v: number, heading: Vec2): Vec2 {
		const { distance, awayU, awayV } = nearestOpening(this.wall.openings, u, v, OPENING_REACH);
		if (distance >= OPENING_REACH) return [0, 0];
		const weight = (OPENING_REACH - distance) / OPENING_REACH;
		const slide = heading[1] * awayU - heading[0] * awayV >= 0 ? 0.9 : -0.9;
		return [(awayU * 2.2 - awayV * slide) * weight, (awayV * 2.2 + awayU * slide) * weight];
	}

	/** Pull in [-1, 1] toward the nearest trellis. */
	private guidePull(u: number): number {
		const { guides } = this.wall;
		if (guides.length === 0) return 0;
		const nearest = guides.reduce((a, b) => (Math.abs(u - b) < Math.abs(u - a) ? b : a));
		return clamp((nearest - u) * 1.6, -1, 1);
	}
}

/** Normalizes a direction; a zero vector becomes straight up. */
export function unit(u: number, v: number): Vec2 {
	const length = Math.hypot(u, v);
	return length < 1e-5 ? [0, 1] : [u / length, v / length];
}
