/** Cuts convex polygons at horizontal planes, so that their parts bend with a curved profile. */

import type { Corner } from './tube-types.ts';
import { mix, mixPoint } from './vector-math.ts';

/** Splits a polygon at rising heights; neighbors that share an edge receive the same new corners. */
export function cutAtHeights(
	corners: readonly Corner[],
	heights: readonly number[]
): (readonly Corner[])[] {
	const parts: (readonly Corner[])[] = [];
	let rest = corners;
	for (const y of heights) {
		const below = clip(rest, y, -1);
		if (below.length > 2) parts.push(below);
		rest = clip(rest, y, 1);
		if (rest.length < 3) return parts;
	}
	parts.push(rest);
	return parts;
}

/** Keeps the part of a polygon above (`1`) or below (`-1`) a height. */
function clip(corners: readonly Corner[], y: number, side: 1 | -1): Corner[] {
	return corners.flatMap((corner, i) => {
		const next = corners[(i + 1) % corners.length];
		const [here, there] = [(corner.at[1] - y) * side, (next.at[1] - y) * side];
		const kept = here >= 0 ? [corner] : [];
		if (here * there >= 0) return kept;
		return [...kept, between(corner, next, here / (here - there))];
	});
}

/** Corner on an edge between two corners. */
function between(from: Corner, to: Corner, t: number): Corner {
	const { at, normal, uv = [at[0], at[1]] } = from;
	const { at: end, normal: other, uv: last = [end[0], end[1]] } = to;
	return {
		at: mixPoint(at, end, t),
		normal: normal && other && mixPoint(normal, other, t),
		uv: [mix(uv[0], last[0], t), mix(uv[1], last[1], t)]
	};
}
