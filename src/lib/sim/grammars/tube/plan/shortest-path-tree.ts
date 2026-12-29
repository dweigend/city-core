/**
 * Single-tree shortest paths from one origin over a directed graph in CSR form.
 *
 * Taken over from city-reference `graph-shortest-path-tree.ts` (networkx `weighted.py`,
 * BSD-3-Clause; E. W. Dijkstra, "A Note on Two Problems in Connexion with Graphs", 1959).
 */

/** Adjacency with non-negative weights; a non-finite weight hides its edge. */
export interface WeightedAdjacency {
	/** Offsets into `edgeTarget` and `edgeWeight`, one more than there are nodes. */
	readonly edgeStart: Int32Array;
	/** Neighbor of each outgoing edge. */
	readonly edgeTarget: Int32Array;
	/** Traversal cost of each outgoing edge. */
	readonly edgeWeight: Float64Array;
}

/** Costs and predecessors toward the origin. */
export interface ShortestPathTree {
	/** Accumulated cost from the origin, `Infinity` for unreachable nodes. */
	readonly distances: Float64Array;
	/** Previous node toward the origin, `-1` for the origin and unreachable nodes. */
	readonly predecessors: Int32Array;
}

interface HeapEntry {
	readonly node: number;
	readonly distance: number;
}

/** Runs Dijkstra from `origin`; equal costs keep the predecessor that was found first. */
export function shortestPathTree(graph: WeightedAdjacency, origin: number): ShortestPathTree {
	const nodeCount = graph.edgeStart.length - 1;
	const tree: ShortestPathTree = {
		distances: new Float64Array(nodeCount).fill(Infinity),
		predecessors: new Int32Array(nodeCount).fill(-1)
	};
	const isSettled = new Uint8Array(nodeCount);
	const heap: HeapEntry[] = [{ node: origin, distance: 0 }];
	tree.distances[origin] = 0;
	while (heap.length > 0) {
		const nearest = popNearest(heap);
		if (isSettled[nearest.node]) continue;
		isSettled[nearest.node] = 1;
		relaxEdges(graph, nearest, tree, heap);
	}
	return tree;
}

/** Offers the path over a settled node to all its neighbors. */
function relaxEdges(
	{ edgeStart, edgeTarget, edgeWeight }: WeightedAdjacency,
	{ node, distance }: HeapEntry,
	{ distances, predecessors }: ShortestPathTree,
	heap: HeapEntry[]
): void {
	for (let edge = edgeStart[node]; edge < edgeStart[node + 1]; edge++) {
		const target = edgeTarget[edge];
		const candidate = distance + edgeWeight[edge];
		if (!(candidate < distances[target])) continue;
		distances[target] = candidate;
		predecessors[target] = node;
		pushEntry(heap, { node: target, distance: candidate });
	}
}

/** Adds an entry to the binary heap. */
function pushEntry(heap: HeapEntry[], entry: HeapEntry): void {
	let slot = heap.length;
	while (slot > 0) {
		const parent = (slot - 1) >>> 1;
		if (heap[parent].distance <= entry.distance) break;
		heap[slot] = heap[parent];
		slot = parent;
	}
	heap[slot] = entry;
}

/** Removes the entry with the smallest distance from a heap that is not empty. */
function popNearest(heap: HeapEntry[]): HeapEntry {
	const first = heap[0];
	const tail = heap.pop();
	if (!tail || heap.length === 0) return first;
	let slot = 0;
	for (let left = 1; left < heap.length; left = slot * 2 + 1) {
		const right = left + 1;
		const isRight = right < heap.length && heap[right].distance < heap[left].distance;
		const nearer = isRight ? right : left;
		if (heap[nearer].distance >= tail.distance) break;
		heap[slot] = heap[nearer];
		slot = nearer;
	}
	heap[slot] = tail;
	return first;
}
