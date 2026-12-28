/** Traces the closed borders around the positive samples of a scalar raster. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { signedArea } from '../../facade/convex-cell.ts';

/** Largest raster side in samples. */
export const MAX_SAMPLES = 128;

/** Row-major samples from the lower left; sample `i` lies at `i + 0.5` raster cells. */
export interface ScalarRaster {
	readonly columns: number;
	readonly rows: number;
	/** Positive where the wall is open, negative where it is solid. */
	readonly values: Float64Array;
}

/** Nearest that a border may come to a sample, in cells, so that ribs keep a width. */
const MIN_OFFSET = 0.2;

/**
 * Directed segments per marching-squares case as [startX, startY, endX, endY] in half cells.
 * Case bits: 1 = upper left, 2 = upper right, 4 = lower right, 8 = lower left.
 */
const CASES: readonly (readonly number[])[] = [
	[],
	[2, 3, 1, 2],
	[3, 2, 2, 3],
	[3, 2, 1, 2],
	[2, 1, 3, 2],
	[2, 3, 1, 2, 2, 1, 3, 2],
	[2, 1, 2, 3],
	[2, 1, 1, 2],
	[1, 2, 2, 1],
	[2, 3, 2, 1],
	[1, 2, 2, 1, 3, 2, 2, 3],
	[3, 2, 2, 1],
	[1, 2, 3, 2],
	[2, 3, 3, 2],
	[1, 2, 2, 3],
	[]
];

/*
 * Copyright 2012-2026 Mike Bostock
 *
 * Permission to use, copy, modify, and/or distribute this software for any purpose
 * with or without fee is hereby granted, provided that the above copyright notice
 * and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
 * REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
 * FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
 * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
 * OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
 * TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
 * THIS SOFTWARE.
 */

/**
 * Returns one counterclockwise ring in raster cells per open part, without the borders of solid
 * islands. Open parts that only meet diagonally stay apart. The outermost samples must be solid.
 *
 * @source https://github.com/d3/d3-contour/blob/main/src/contours.js#L83 (isorings and smoothLinear, Mike Bostock, ISC)
 * Adapted from city-reference/grid-trace-contour-rings.ts.
 */
// deviation: keeps borders away from the samples and drops the rings of solid islands.
export function contourRings(raster: ScalarRaster): Vector2[][] {
	const { columns, rows, values } = raster;
	if (Math.max(columns, rows) > MAX_SAMPLES || values.length !== columns * rows) {
		throw new RangeError(`raster must fill at most ${MAX_SAMPLES} x ${MAX_SAMPLES} samples`);
	}
	const stride = 2 * columns;
	const next = linkSegments(raster, stride);
	const rings: Vector2[][] = [];
	for (let start = 0; start < next.length; start++) {
		const ring: Vector2[] = [];
		for (let at = start; next[at] >= 0; ) {
			ring.push(crossing(raster, (at % stride) / 2, Math.floor(at / stride) / 2));
			const following = next[at];
			next[at] = -1;
			at = following;
		}
		if (ring.length > 2 && signedArea(ring) < 0) rings.push(ring.reverse());
	}
	return rings;
}

/** Maps the start of every segment to its end; every crossing starts exactly one segment. */
function linkSegments({ columns, rows, values }: ScalarRaster, stride: number): Int32Array {
	const next = new Int32Array(stride * 2 * rows).fill(-1);
	const open = (x: number, y: number): number => Number(values[y * columns + x] > 0);
	for (let i = 0; i < (columns - 1) * (rows - 1); i++) {
		const x = i % (columns - 1);
		const y = Math.floor(i / (columns - 1));
		const corners = open(x, y + 1) + 2 * open(x + 1, y + 1) + 4 * open(x + 1, y) + 8 * open(x, y);
		const segments = CASES[corners];
		const origin = 2 * y * stride + 2 * x;
		for (let j = 0; j < segments.length; j += 4) {
			const [startX, startY, endX, endY] = segments.slice(j, j + 4);
			next[origin + startY * stride + startX] = origin + endY * stride + endX;
		}
	}
	return next;
}

/** Moves a midpoint between two samples to the interpolated zero. */
function crossing({ columns, values }: ScalarRaster, x: number, y: number): Vector2 {
	const upright = Number.isInteger(y);
	const after = Math.floor(y) * columns + Math.floor(x);
	const from = values[after - (upright ? columns : 1)];
	const share = from / (from - values[after]);
	const offset = Math.max(MIN_OFFSET, Math.min(1 - MIN_OFFSET, share)) - 0.5;
	return upright ? new Vector2(x, y + offset) : new Vector2(x + offset, y);
}
