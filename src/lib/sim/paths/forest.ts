/**
 * Disjoint sets for joining banks and, independently, for merging neighboring cells.
 *
 * Adapted from city-reference/graph-disjoint-set.ts (deterministic first-root mode).
 * @source https://github.com/networkx/networkx/blob/main/networkx/utils/union_find.py
 */

/** Tracks component representatives without storing a second graph. */
export class Forest {
	private readonly parents: Uint32Array;

	/** Initially every index is a separate component. */
	constructor(size: number) {
		this.parents = Uint32Array.from({ length: size }, (_, i) => i);
	}

	/** Shortens the path to the component's current representative. */
	root(index: number): number {
		const parents = this.parents;
		let current = index;
		while (parents[current] !== current) {
			current = parents[current] = parents[parents[current]];
		}
		return current;
	}

	/** Retains the first representative. Returns false if the link would form a cycle. */
	join(first: number, second: number): boolean {
		const left = this.root(first);
		const right = this.root(second);
		if (left === right) return false;
		this.parents[right] = left;
		return true;
	}
}
