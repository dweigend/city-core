/** Joins integer elements into sets, to test which parts of a raster are connected. */

/** Partition of the integers from 0 to `size - 1`. */
export interface DisjointSet {
	/** Returns the element that represents the set of `index`. */
	find(index: number): number;
	/** Merges the sets of two elements. */
	union(first: number, second: number): void;
}

/**
 * Creates a partition in which every element forms its own set.
 *
 * @source https://github.com/networkx/networkx/blob/main/networkx/utils/union_find.py (UnionFind, BSD-3-Clause)
 * Adapted from city-reference/graph-disjoint-set.ts.
 */
// deviation: keeps only find and union, always weighted, because rasters need nothing else.
export function disjointSet(size: number): DisjointSet {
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
