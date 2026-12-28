/** Reduces the corners of traced lines and aperture rings within a metric tolerance. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { signedArea } from '../../facade/convex-cell.ts';
import { extentsMeet, isSimpleRing, ringExtent, ringsApart } from './ring-clearance.ts';

/** Least concrete, in meters, that a simplified ring leaves beside another one. */
const MIN_RIB = 0.08;
/** Shares of the tolerance tried in turn before a ring stays as it is. */
const TRIALS = [1, 0.5, 0.25];

/**
 * Simplifies disjoint counterclockwise rings. The result stays simple and disjoint: a ring that
 * would cross itself or come too close to another one takes a smaller tolerance.
 */
export function simplifyRings(rings: readonly Vector2[][], tolerance: number): Vector2[][] {
	const result = rings.slice();
	const reach = result.map(ringExtent);
	for (const [i, ring] of rings.entries()) {
		const near = result.filter(
			(_, j) => j !== i && extentsMeet(reach[i], reach[j], tolerance + MIN_RIB)
		);
		const simpler = TRIALS.map((share) => simplifyRing(ring, tolerance * share)).find(
			(trial) =>
				trial.length > 2 &&
				signedArea(trial) > 0 &&
				isSimpleRing(trial) &&
				near.every((other) => ringsApart(trial, other, MIN_RIB))
		);
		if (simpler) result[i] = simpler;
	}
	return result;
}

/** Removes corners that form a triangle less than `least` meters high with both of their neighbors. */
export function dropFlatCorners(ring: readonly Vector2[], least: number): Vector2[] {
	const kept: Vector2[] = [];
	for (const [i, point] of ring.entries()) {
		const before = kept[kept.length - 1] ?? ring[ring.length - 1];
		const after = ring[(i + 1) % ring.length];
		const area = after.clone().sub(before).cross(point.clone().sub(before));
		const longest = Math.max(
			before.distanceTo(after),
			before.distanceTo(point),
			point.distanceTo(after)
		);
		if (Math.abs(area) >= least * longest) kept.push(point);
	}
	return kept;
}

/** Starts at the corner farthest from the first one, so that a true corner closes the ring. */
function simplifyRing(ring: readonly Vector2[], tolerance: number): Vector2[] {
	const distances = ring.map((point) => point.distanceToSquared(ring[0]));
	const start = distances.indexOf(Math.max(...distances));
	const loop = [...ring.slice(start), ...ring.slice(0, start + 1)];
	return simplifyPolyline(loop, tolerance).slice(0, -1);
}

/* Copyright (c) 2017, Vladimir Agafonkin. All rights reserved.
 * Redistribution and use in source and binary forms, with or without modification, are
 * permitted provided that the following conditions are met:
 * 1. Redistributions of source code must retain the above copyright notice, this list
 *    of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice, this list
 *    of conditions and the following disclaimer in the documentation and/or other materials
 *    provided with the distribution.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY
 * EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL
 * THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
 * SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT
 * OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
 * HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR
 * TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE,
 * EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */

/**
 * @source https://github.com/mourner/simplify-js/blob/master/simplify.js (Simplify.js, Vladimir Agafonkin, BSD-2-Clause)
 * Adapted from city-reference/geometry-simplify-polyline.ts.
 */
// deviation: uses the Douglas–Peucker pass on metric Vector2 samples without a radial prepass.
export function simplifyPolyline(points: readonly Vector2[], tolerance: number): Vector2[] {
	const last = points.length - 1;
	const keep = new Uint8Array(points.length);
	const stack = [0, last];
	keep[0] = keep[last] = 1;
	while (stack.length) {
		const end = stack.pop() ?? last;
		const start = stack.pop() ?? 0;
		const split = farthest(points, start, end, tolerance ** 2);
		if (split < 0) continue;
		keep[split] = 1;
		stack.push(start, split, split, end);
	}
	return points.filter((_, i) => keep[i]);
}

function farthest(points: readonly Vector2[], start: number, end: number, limit: number): number {
	const from = points[start];
	const delta = points[end].clone().sub(from);
	const square = delta.lengthSq();
	const inverse = square === 0 ? 0 : 1 / square;
	let split = -1;
	for (let i = start + 1; i < end; i++) {
		const { x, y } = points[i];
		const along = ((x - from.x) * delta.x + (y - from.y) * delta.y) * inverse;
		const t = Math.max(0, Math.min(1, along));
		const distance = (x - from.x - t * delta.x) ** 2 + (y - from.y - t * delta.y) ** 2;
		if (distance <= limit) continue;
		limit = distance;
		split = i;
	}
	return split;
}
