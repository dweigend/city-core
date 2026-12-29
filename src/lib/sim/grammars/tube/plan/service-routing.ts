/** Routes demands to roof or ground; `gather` discounts shared links so that trunks form. */

import { mix } from '../core/vector-math.ts';
import { type Demand, isRising, MEDIA } from './service-demand.ts';
import { type ServiceGrid, weightedGrid } from './service-grid.ts';
import { shortestPathTree } from './shortest-path-tree.ts';

/** Trees of all media on one grid. Every node belongs to at most one medium. */
export interface RouteForest {
	readonly grid: ServiceGrid;
	/** Index into `MEDIA`, `-1` for free nodes. */
	readonly medium: Int8Array;
	/** Next node toward the terminal, `TERMINAL` at its last node, `-1` for free nodes. */
	readonly parent: Int32Array;
	/** Flow that enters at each node. */
	readonly inflow: Float64Array;
	/** Links used by any route. */
	readonly isUsed: Uint8Array;
}

interface RouteStep {
	readonly from: number;
	readonly to: number;
	readonly link: number;
}

/** Parent of the last node before the roof or the ground. */
export const TERMINAL = -2;
/** Most changes of direction between a cluster and the end of its route. */
const MAX_BENDS = 2;
/** Largest share of bays with an upright duct. */
const MAX_DUCT_BAYS = 0.6;
/** Cost of a new lane in meters without and with full gathering. */
const NEW_LANE = [2, 60] as const;
/** Discount on shared links at full gathering. */
const SHARED_DISCOUNT = 0.9;
/** Lanes around a cluster that may take its connection. */
const LANE_CHOICES = 5;

/** Routes all demands in the given order; those without a clean route stay inside the building. */
export function routeDemands(
	grid: ServiceGrid,
	demands: readonly Demand[],
	gather: number
): RouteForest {
	const forest: RouteForest = {
		grid,
		medium: new Int8Array(grid.nodeCount).fill(-1),
		parent: new Int32Array(grid.nodeCount).fill(-1),
		inflow: new Float64Array(grid.nodeCount),
		isUsed: new Uint8Array(grid.isBlocked.length)
	};
	for (const demand of demands) {
		const node = entryNode(forest, demand);
		if (node !== undefined) routeDemand(forest, demand, node, gather);
	}
	return forest;
}

/** Free or related node closest to the middle of the cluster. */
function entryNode({ grid, medium }: RouteForest, demand: Demand): number | undefined {
	const { chart, heights } = grid;
	const { s: center, storeys } = demand.cluster;
	const index = MEDIA.indexOf(demand.medium);
	// Ducts enter at the far end of the band, so that they serve all of its storeys on their way.
	const inlet = isRising(demand.medium) ? storeys[0] : storeys[storeys.length - 1];
	const below = heights.findLastIndex((y) => y < inlet.y1);
	const level = Math.max(0, below);
	const distance = (s: number) => {
		const direct = Math.abs(s - center);
		return chart.isPeriodic ? Math.min(direct, chart.length - direct) : direct;
	};
	const nearest = chart.lanes.toSorted((a, b) => distance(a.s) - distance(b.s));
	// Every medium starts its search one lane further out, so that bundles stand side by side.
	const choices = nearest.slice(index, index + LANE_CHOICES);
	const nodes = choices.map((lane) => lane.index * heights.length + level);
	return nodes.find((node) => medium[node] === -1 || medium[node] === index);
}

/** Adds one route to its forest unless it breaks the rules for bends and open bays. */
function routeDemand(forest: RouteForest, demand: Demand, node: number, gather: number): void {
	const { grid, medium, parent, inflow, isUsed } = forest;
	const index = MEDIA.indexOf(demand.medium);
	const added = medium[node] === index ? [] : findRoute(forest, node, index, gather);
	if (!added) return;
	const before = { parent: parent.slice(), medium: medium.slice() };
	for (const { from, to } of added) {
		parent[from] = to;
		medium[from] = index;
	}
	const isCrowded = countDuctBays(forest) > Math.floor(grid.chart.bays * MAX_DUCT_BAYS + 1e-9);
	if (countBends(forest, node) > MAX_BENDS || isCrowded) {
		parent.set(before.parent);
		medium.set(before.medium);
		return;
	}
	for (const { link } of added) isUsed[link] = 1;
	inflow[node] += demand.amount;
}

/** Counts turns from a node down to its terminal; both ends are upright. */
function countBends({ grid, parent }: RouteForest, from: number): number {
	const laneOf = (node: number) => Math.floor(node / grid.heights.length);
	let [bends, wasUpright] = [0, true];
	for (let node = from; parent[node] !== TERMINAL; node = parent[node]) {
		const isUpright = laneOf(parent[node]) === laneOf(node);
		if (node !== from && isUpright !== wasUpright) bends++;
		wasUpright = isUpright;
	}
	return wasUpright ? bends : bends + 1;
}

/** Number of bays that hold an upright duct. */
function countDuctBays({ grid, parent }: RouteForest): number {
	const laneOf = (node: number) => Math.floor(node / grid.heights.length);
	const bays = new Set<string>();
	parent.forEach((next, node) => {
		const isUpright = next === TERMINAL || (next >= 0 && laneOf(next) === laneOf(node));
		if (isUpright) bays.add(grid.chart.lanes[laneOf(node)].bay);
	});
	return bays.size;
}

/** New steps from a node to its terminal or to the first node of the same medium. */
function findRoute(
	forest: RouteForest,
	node: number,
	index: number,
	gather: number
): RouteStep[] | undefined {
	const { grid, medium } = forest;
	const origin = grid.nodeCount * 2;
	const graph = weightedGrid(grid, edgeWeight(forest, index, gather));
	const { distances, predecessors } = shortestPathTree(graph, origin);
	const upright = node * 2;
	let state = distances[upright] <= distances[upright + 1] ? upright : upright + 1;
	if (!Number.isFinite(distances[state])) return undefined;
	const steps: RouteStep[] = [];
	while (state !== origin) {
		const from = state >> 1;
		if (steps.length > 0 && medium[from] === index) break;
		const previous = predecessors[state];
		const to = previous === origin ? TERMINAL : previous >> 1;
		steps.push({ from, to, link: linkBetween(grid, previous, state) });
		state = previous;
	}
	return steps;
}

/** Costs for one medium: air and safety end at the roof, water and power at the ground. */
function edgeWeight(
	{ grid: { edges, isBlocked }, medium, isUsed }: RouteForest,
	index: number,
	gather: number
): (edge: number) => number {
	const side = isRising(MEDIA[index]) ? 1 : -1;
	const opening = mix(...NEW_LANE, gather);
	return (edge) => {
		const link = edges.link[edge];
		const terminal = edges.terminal[edge];
		const owner = medium[edges.target[edge] >> 1];
		const isForeign = owner !== -1 && owner !== index;
		const isWrongEnd = terminal !== 0 && terminal !== side;
		if (isBlocked[link] || isForeign || isWrongEnd) return Infinity;
		const isShared = isUsed[link] === 1 && owner === index;
		if (terminal !== 0) return isShared ? 0 : opening;
		return edges.cost[edge] * (isShared ? 1 - SHARED_DISCOUNT * gather : 1);
	};
}

function linkBetween({ edges }: ServiceGrid, from: number, to: number): number {
	for (let edge = edges.start[from]; edge < edges.start[from + 1]; edge++)
		if (edges.target[edge] === to) return edges.link[edge];
	return -1;
}
