/**
 * Clips convex polyhedra by planes.
 *
 * Adapted from `city-reference/geometry-clip-polyhedron.ts` after Rycroft 2009, "VORO++: A
 * three-dimensional Voronoi cell library in C++", Chaos 19, 041111 (BSD-3-Clause).
 */

import type { Plane } from 'three/src/math/Plane.js';
import { Vector3 } from 'three/src/math/Vector3.js';

/** Vertices closer to a plane, in meters, lie on it. */
const PLANE_TOLERANCE = 1e-7;

/** Closed convex body in meters. */
export interface ConvexSolid {
	readonly points: readonly Vector3[];
	/** Point indices of each face, counterclockwise from outside. */
	readonly faces: readonly (readonly number[])[];
}

/** Corner bits of a cube face: x is bit 0, y bit 1 and z bit 2. */
const CUBE = [
	[0, 4, 6, 2],
	[1, 3, 7, 5],
	[0, 1, 5, 4],
	[2, 6, 7, 3],
	[0, 2, 3, 1],
	[4, 5, 7, 6]
] as const;

/** Intersects the half-spaces behind all planes within `reach` meters of a center. */
export function convexSolid(
	planes: readonly Plane[],
	center: Vector3,
	reach: number
): ConvexSolid | undefined {
	const points = Array.from({ length: 8 }, (_, i) =>
		new Vector3(i & 1, (i >> 1) & 1, i >> 2)
			.subScalar(0.5)
			.multiplyScalar(2 * reach)
			.add(center)
	);
	return planes.reduce<ConvexSolid | undefined>(
		(solid, plane) => solid && clipPolyhedron(solid, plane),
		{ points, faces: CUBE }
	);
}

/*
 * Voro++ Copyright (c) 2008, The Regents of the University of California, through Lawrence
 * Berkeley National Laboratory (subject to receipt of any required approvals from the U.S.
 * Dept. of Energy). All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without modification, are
 * permitted provided that the following conditions are met:
 *
 * (1) Redistributions of source code must retain the above copyright notice, this list of
 * conditions and the following disclaimer.
 *
 * (2) Redistributions in binary form must reproduce the above copyright notice, this list of
 * conditions and the following disclaimer in the documentation and/or other materials provided
 * with the distribution.
 *
 * (3) Neither the name of the University of California, Lawrence Berkeley National Laboratory,
 * U.S. Dept. of Energy nor the names of its contributors may be used to endorse or promote
 * products derived from this software without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS
 * OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
 * COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
 * EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
 * SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
 * HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR
 * TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE,
 * EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 *
 * You are under no obligation whatsoever to provide any bug fixes, patches, or upgrades to the
 * features, functionality or performance of the source code ("Enhancements") to anyone;
 * however, if you choose to make your Enhancements available either publicly, or directly to
 * Lawrence Berkeley National Laboratory, without imposing a separate written license agreement
 * for such Enhancements, then you hereby grant the following license: a non-exclusive,
 * royalty-free perpetual license to install, use, modify, prepare derivative works,
 * incorporate into other computer software, distribute, and sublicense such enhancements or
 * derivative works thereof, in binary and source code form.
 */

/**
 * Keeps the part of a solid behind a plane, or returns undefined when none remains.
 *
 * @source https://github.com/chr1shr/voro/blob/master/src/cell.cc (Voro++, Chris Rycroft, BSD-3-Clause)
 * Adapted from city-reference/geometry-clip-polyhedron.ts.
 */
function clipPolyhedron(solid: ConvexSolid, plane: Plane): ConvexSolid | undefined {
	const distances = solid.points.map((point) => {
		const distance = plane.distanceToPoint(point);
		return Math.abs(distance) <= PLANE_TOLERANCE ? 0 : distance;
	});
	if (!distances.some((distance) => distance > 0)) return solid;
	if (!distances.some((distance) => distance < 0)) return;
	const points: Vector3[] = [];
	const placed = new Map<string, number>();
	const place = (key: string, point: () => Vector3): number => {
		const index = placed.get(key) ?? points.length;
		if (index === points.length) points.push(point());
		placed.set(key, index);
		return index;
	};
	const clipped = solid.faces.map((face) =>
		face.flatMap((from, i) => {
			const to = face[(i + 1) % face.length];
			const kept = distances[from] <= 0 ? [place(`${from}`, () => solid.points[from])] : [];
			if (distances[from] * distances[to] >= 0) return kept;
			// Both faces of an edge interpolate in the same direction and so share one exact point.
			const [low, high] = from < to ? [from, to] : [to, from];
			const share = distances[low] / (distances[low] - distances[high]);
			const cut = () => solid.points[low].clone().lerp(solid.points[high], share);
			return [...kept, place(`${low}/${high}`, cut)];
		})
	);
	const faces = clipped.filter((face) => face.length >= 3);
	const cap = capLoop(faces);
	return cap && { points, faces: [...faces, cap] };
}

/** Chains the edges that lost their second face into the face on the clip plane. */
function capLoop(faces: readonly (readonly number[])[]): number[] | undefined {
	const edges = faces.flatMap((face) =>
		face.map((from, i) => [from, face[(i + 1) % face.length]] as const)
	);
	const directed = new Set(edges.map(([from, to]) => `${from}/${to}`));
	const next = new Map(
		edges.filter(([from, to]) => !directed.has(`${to}/${from}`)).map(([from, to]) => [to, from])
	);
	const [start] = next.keys();
	const loop: number[] = [];
	for (let at: number | undefined = start; at !== undefined && loop.length < next.size; ) {
		loop.push(at);
		at = next.get(at);
	}
	return loop.length >= 3 && next.get(loop[loop.length - 1]) === start ? loop : undefined;
}
