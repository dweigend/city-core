/**
 * Creates a seeded two-dimensional simplex gradient sampler.
 *
 * @source   https://github.com/jwagner/simplex-noise.js/blob/main/simplex-noise.ts#L111
 * @language TypeScript
 * @paper    Stefan Gustavson, Simplex noise demystified (2005)
 * @runs     cpu
 * @input    seed: unsigned 32-bit integer, x and z: unitless signed 32-bit lattice range
 * @output   A continuous sampler returning values in [-1, 1].
 *
 * @example
 * const elevation = simplex2d(42)(0.25, 0.75);
 */
/*
 * A fast javascript implementation of simplex noise by Jonas Wagner

Based on a speed-improved simplex noise algorithm for 2D, 3D and 4D in Java.
Which is based on example code by Stefan Gustavson (stegu@itn.liu.se).
With Optimisations by Peter Eastman (peastman@drizzle.stanford.edu).
Better rank ordering method by Stefan Gustavson in 2012.

 Copyright (c) 2024 Jonas Wagner

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

 The above copyright notice and this permission notice shall be included in all
 copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 SOFTWARE.
 */

import { rng } from '../seeded-random.ts';

/** Equilateral triangle coordinates, squared support radius and unit amplitude normalization. */
const simplex = {
	skew: (Math.sqrt(3) - 1) / 2,
	unskew: (3 - Math.sqrt(3)) / 6,
	support: 0.5,
	scale: 70
} as const;

/** Repeat a byte permutation twice so adjacent cells can index past its seam. */
const period = 256;
const repetitions = 2;
const directionsX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0] as const;
const directionsZ = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1] as const;

/** Builds a deterministic gradient table once per field. Coordinates are in lattice units. */
export function simplex2d(seed: number): (x: number, z: number) => number {
	const contribution = gradientSampler(seed);
	return (x, z) => {
		const skew = (x + z) * simplex.skew;
		const column = Math.floor(x + skew);
		const row = Math.floor(z + skew);
		const shift = (column + row) * simplex.unskew;
		const u = x - (column - shift);
		const v = z - (row - shift);
		const stepX = Number(u > v);
		const stepZ = 1 - stepX;
		const i = column & (period - 1);
		const j = row & (period - 1);
		const start = contribution(i, j, u, v);
		const middle = contribution(
			i + stepX,
			j + stepZ,
			u - stepX + simplex.unskew,
			v - stepZ + simplex.unskew
		);
		const opposite = contribution(
			i + 1,
			j + 1,
			u - 1 + 2 * simplex.unskew,
			v - 1 + 2 * simplex.unskew
		);
		return simplex.scale * (start + middle + opposite);
	};
}

/** Precomputes gradient components for repeated corner evaluations. */
function gradientSampler(seed: number) {
	const permutation = shuffle(seed);
	const gradientsX = Int8Array.from(permutation, (key) => directionsX[key % directionsX.length]);
	const gradientsZ = Int8Array.from(permutation, (key) => directionsZ[key % directionsZ.length]);

	return function contribution(column: number, row: number, x: number, z: number): number {
		const weight = simplex.support - x * x - z * z;
		if (weight <= 0) return 0;
		const index = column + permutation[row];
		const projection = gradientsX[index] * x + gradientsZ[index] * z;
		const squared = weight * weight;
		return squared * squared * projection;
	};
}

/** Uses the core Mulberry32 stream for the forward Fisher-Yates shuffle. */
function shuffle(seed: number): Uint8Array {
	const draw = rng(seed);
	const keys = new Uint8Array(period * repetitions);
	for (let index = 0; index < period; index++) keys[index] = index;
	for (let index = 0; index < period - 1; index++) {
		const partner = index + Math.floor(draw() * (period - index));
		const saved = keys[partner];
		keys[partner] = keys[index];
		keys[index] = saved;
	}
	keys.copyWithin(period, 0, period);
	return keys;
}
