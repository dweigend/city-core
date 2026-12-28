/** Turns scalar fields into apertures whose concrete stays in one piece. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { simplifyRings } from '../core/simplify-ring.ts';
import { contourRings, type ScalarRaster } from './contour-rings.ts';

/** Partition of the integers from 0 to `size - 1`. */
interface DisjointSet {
	/** Returns the element that represents the set of `index`. */
	find(index: number): number;
	/** Merges the sets of two elements. */
	union(first: number, second: number): void;
}

/** Solid islands of fewer samples vanish; larger ones get a strut. */
const MIN_ISLAND = 6;
/** Deviation that drops needless points of a border, in raster cells. */
const STRAIGHTNESS = 0.1;

/**
 * Traces the open parts of a raster as disjoint, simply connected rings in raster cells. The outer
 * samples become solid, and every solid island is removed or tied to the concrete below it.
 */
export function fieldHoles(raster: ScalarRaster): Vector2[][] {
	const { columns, rows } = raster;
	const values = raster.values.map((value, cell) => {
		const column = cell % columns;
		const inside = column > 0 && column < columns - 1 && cell >= columns;
		return inside && cell < columns * (rows - 1) ? value : -Math.abs(value) - Number.EPSILON;
	});
	bindIslands({ columns, rows, values });
	return simplifyRings(contourRings({ columns, rows, values }), STRAIGHTNESS);
}

/** Lowest level that leaves at most `1 - solid` of the samples above it. */
export function shareLevel(values: Float64Array, solid: number): number {
	const sorted = values.slice().sort();
	return sorted[Math.min(sorted.length - 1, Math.floor(solid * sorted.length))];
}

function bindIslands(raster: ScalarRaster): void {
	const { values } = raster;
	const parts = solidParts(raster);
	const sizes = new Uint32Array(values.length);
	for (const cell of values.keys()) sizes[parts.find(cell)]++;
	// Cells come row by row, so the first one of an island is a lowest one.
	for (const cell of values.keys()) {
		const part = parts.find(cell);
		if (values[cell] > 0 || part === parts.find(0)) continue;
		if (sizes[part] < MIN_ISLAND) {
			values[cell] = Math.abs(values[cell]) + Number.EPSILON;
			continue;
		}
		parts.union(cell, addStrut(raster, cell));
	}
}

/** Fills the open samples below an island and returns the solid one that carries the strut. */
function addStrut({ columns, values }: ScalarRaster, island: number): number {
	let below = island - columns;
	for (; values[below] > 0; below -= columns) values[below] = -values[below];
	return below;
}

/** Joins solid samples that touch, also diagonally as in the contours. */
function solidParts({ columns, values }: ScalarRaster): DisjointSet {
	const parts = disjointSet(values.length);
	// Steps that wrap around a row end only join samples of the solid border.
	for (const step of [1, columns - 1, columns, columns + 1]) joinSteps(parts, values, step);
	return parts;
}

function joinSteps(parts: DisjointSet, values: Float64Array, step: number): void {
	for (let cell = step; cell < values.length; cell++) {
		if (values[cell] <= 0 && values[cell - step] <= 0) parts.union(cell, cell - step);
	}
}

/*
 * Copyright (c) 2004-2026, NetworkX Developers
 * Aric Hagberg <hagberg@lanl.gov>
 * Dan Schult <dschult@colgate.edu>
 * Pieter Swart <swart@lanl.gov>
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without modification, are
 * permitted provided that the following conditions are met:
 *
 * - Redistributions of source code must retain the above copyright notice, this list of
 *   conditions and the following disclaimer.
 *
 * - Redistributions in binary form must reproduce the above copyright notice, this list of
 *   conditions and the following disclaimer in the documentation and/or other materials
 *   provided with the distribution.
 *
 * - Neither the name of the NetworkX Developers nor the names of its contributors may be used
 *   to endorse or promote products derived from this software without specific prior written
 *   permission.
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
 */

/**
 * Creates a partition in which every element forms its own set.
 *
 * @source https://github.com/networkx/networkx/blob/main/networkx/utils/union_find.py (UnionFind, BSD-3-Clause)
 * Adapted from city-reference/graph-disjoint-set.ts.
 */
// deviation: keeps only find and union, always weighted, because rasters need nothing else.
function disjointSet(size: number): DisjointSet {
	const parents = Uint32Array.from({ length: size }, (_, i) => i);
	const weights = new Uint32Array(size).fill(1);
	const find = (index: number): number => {
		let current = index;
		while (parents[current] !== current) {
			parents[current] = parents[parents[current]];
			current = parents[current];
		}
		return current;
	};
	const union = (first: number, second: number): void => {
		const [a, b] = [find(first), find(second)];
		if (a === b) return;
		const [root, child] = weights[a] < weights[b] ? [b, a] : [a, b];
		parents[child] = root;
		weights[root] += weights[child];
	};
	return { find, union };
}
