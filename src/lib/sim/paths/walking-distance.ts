/**
 * Binary-heap Dijkstra trees shared by all queries with the same origin and costs.
 *
 * Adapted from city-reference/graph-shortest-path-tree.ts.
 * @source https://github.com/networkx/networkx/blob/main/networkx/algorithms/shortest_paths/weighted.py#L911
 */

import { across, type Junction, type PathNetwork, type Street } from './street-graph.ts';

interface Visit {
	readonly node: Junction;
	readonly distance: number;
}

/** Distances and predecessor edges indexed by destination vertex. */
export interface WalkTree {
	readonly distances: Float64Array;
	/** Edge index toward the origin, or -1 when unreachable or already there. */
	readonly previous: Int32Array;
}

type Cost = (edge: Street) => number;

/** Discard the returned lookup whenever an edge is inserted or its cost changes. */
export function walkingDistances(graph: PathNetwork, cost: Cost): (origin: Junction) => WalkTree {
	const trees = new Map<number, WalkTree>();
	return (origin) => {
		const tree = trees.get(origin.index);
		if (tree) return tree;
		const next = shortestWalks(graph.nodes.length, origin, cost);
		trees.set(origin.index, next);
		return next;
	};
}

function shortestWalks(count: number, origin: Junction, cost: Cost): WalkTree {
	const distances = new Float64Array(count).fill(Infinity);
	const previous = new Int32Array(count).fill(-1);
	const settled = new Uint8Array(count);
	const queue: Visit[] = [{ node: origin, distance: 0 }];
	distances[origin.index] = 0;
	while (queue.length) {
		const { node, distance } = takeNearest(queue);
		if (settled[node.index]) continue;
		settled[node.index] = 1;
		relax(node, distance, cost, distances, previous, queue);
	}
	return { distances, previous };
}

function relax(
	node: Junction,
	distance: number,
	cost: Cost,
	distances: Float64Array,
	previous: Int32Array,
	queue: Visit[]
): void {
	for (const edge of node.links) {
		if (!edge.open) continue;
		const weight = cost(edge);
		if (!Number.isFinite(weight)) continue;
		const next = across(edge, node);
		const candidate = distance + weight;
		if (candidate >= distances[next.index]) continue;
		distances[next.index] = candidate;
		previous[next.index] = edge.index;
		enqueue(queue, { node: next, distance: candidate });
	}
}

function enqueue(queue: Visit[], visit: Visit): void {
	let slot = queue.length;
	while (slot) {
		const parent = (slot - 1) >>> 1;
		if (queue[parent].distance <= visit.distance) break;
		queue[slot] = queue[parent];
		slot = parent;
	}
	queue[slot] = visit;
}

function takeNearest(queue: Visit[]): Visit {
	const first = queue[0];
	const tail = queue.pop();
	if (!tail || !queue.length) return first;
	let slot = 0;
	for (let left = 1; left < queue.length; left = slot * 2 + 1) {
		const right = left + 1;
		const nearer =
			right < queue.length && queue[right].distance < queue[left].distance ? right : left;
		if (queue[nearer].distance >= tail.distance) break;
		queue[slot] = queue[nearer];
		slot = nearer;
	}
	queue[slot] = tail;
	return first;
}
