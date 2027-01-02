/** Coordinate-free transit graph of the Skyways host: floors are nodes, walks and links are edges. */

import type { PortRef, SkywayTopology, UnitRef } from '#lib';

/** Skyway edge input. Only links built by the planner carry trips. */
export interface TransitLink {
	readonly key: string;
	readonly from: PortRef;
	readonly to: PortRef;
	/** Deck length in meters. */
	readonly length: number;
	/** True once a planner report confirmed the link. */
	readonly built: boolean;
}

/** Shortest connection between two floors. */
export interface TransitRoute {
	/** Weighted walking distance in meters. */
	readonly cost: number;
	/** Keys of the skyways used, from the goal back to the start. */
	readonly links: readonly string[];
}

interface TransitEdge {
	readonly to: string;
	readonly cost: number;
	/** Skyway key, absent for ground walks and vertical cores. */
	readonly link?: string;
}

/** Directed edges by floor node. */
export type TransitGraph = ReadonlyMap<string, readonly TransitEdge[]>;

/** Walking meters charged per floor, and the cost factor that favors a skyway over the street. */
export const defaults = { floorCost: 6, skywayFactor: 0.72 } as const;

/** Connects ground walks, vertical cores and the built links of the current tick. */
export function buildTransitGraph(
	topology: SkywayTopology,
	links: Iterable<TransitLink>
): TransitGraph {
	const graph = new Map<string, TransitEdge[]>();
	const connect = (from: string, to: string, cost: number, link?: string) => {
		append(graph, from, { to, cost, link });
		append(graph, to, { to: from, cost, link });
	};
	for (const unit of topology.units) connectFloors(unit, connect);
	for (const { from, to, length } of topology.ground) {
		connect(floorNode(from, 0), floorNode(to, 0), length);
	}
	for (const { key, from, to, length, built } of links) {
		if (!built) continue;
		const [start, end] = [floorNode(from.unit, from.level), floorNode(to.unit, to.level)];
		connect(start, end, length * defaults.skywayFactor, key);
	}
	return graph;
}

/** Finds the cheapest route with Dijkstra's algorithm, or undefined when none exists. */
export function findRoute(
	graph: TransitGraph,
	start: string,
	goal: string
): TransitRoute | undefined {
	const costs = new Map([[start, 0]]);
	const arrivals = new Map<string, { readonly from: string; readonly link?: string }>();
	const open = new Set([start]);
	const relax = (from: string, { to, link }: TransitEdge, total: number) => {
		if (total >= (costs.get(to) ?? Infinity)) return;
		costs.set(to, total);
		arrivals.set(to, { from, link });
		open.add(to);
	};
	while (open.size) {
		const node = cheapest(open, costs);
		const cost = costs.get(node) ?? 0;
		if (node === goal) return { cost, links: traceLinks(arrivals, goal) };
		open.delete(node);
		for (const edge of graph.get(node) ?? []) relax(node, edge, cost + edge.cost);
	}
	return undefined;
}

/** Stable node key of one floor of a unit. */
export function floorNode(unit: string, level: number): string {
	return `${unit}@${level}`;
}

/** Highest docking floor of a unit, or zero when it only meets the ground. */
export function topFloor(unit: UnitRef): number {
	const docks = unit.ports.filter(({ kind }) => kind !== 'core');
	return Math.max(0, ...docks.map(({ level }) => level));
}

/** Links neighboring docking floors of a unit through its vertical core. */
function connectFloors(
	unit: UnitRef,
	connect: (from: string, to: string, cost: number) => void
): void {
	const floors = [...new Set([0, ...unit.ports.map(({ level }) => level)])];
	floors.sort((first, second) => first - second);
	for (let i = 1; i < floors.length; i++) {
		const [lower, upper] = [floors[i - 1], floors[i]];
		const cost = (upper - lower) * defaults.floorCost;
		connect(floorNode(unit.key, lower), floorNode(unit.key, upper), cost);
	}
}

function append(graph: Map<string, TransitEdge[]>, node: string, edge: TransitEdge): void {
	const edges = graph.get(node);
	if (edges) edges.push(edge);
	else graph.set(node, [edge]);
}

function cheapest(open: ReadonlySet<string>, costs: ReadonlyMap<string, number>): string {
	let [best, lowest] = ['', Infinity];
	for (const node of open) {
		const cost = costs.get(node) ?? Infinity;
		if (best && cost >= lowest) continue;
		[best, lowest] = [node, cost];
	}
	return best;
}

function traceLinks(
	arrivals: ReadonlyMap<string, { readonly from: string; readonly link?: string }>,
	goal: string
): string[] {
	const links: string[] = [];
	for (let step = arrivals.get(goal); step; step = arrivals.get(step.from)) {
		if (step.link) links.push(step.link);
	}
	return links;
}
