/** Routes interdistrict journeys and tributary trips over a shared set of shortest-path trees. */

import type { GridMesh } from '../grid/grid-mesh.ts';
import { center, distance, type Point } from '../grid/planar-geometry.ts';
import type { Landmass } from './landmasses.ts';
import {
	across,
	type Graph,
	type Junction,
	type Link,
	type Street,
	type Vertex
} from './street-graph.ts';
import { rankProfile } from './street-widths.ts';
import { type WalkTree, walkingDistances } from './walking-distance.ts';

interface Trip {
	readonly origin: number;
	readonly fronts: readonly number[];
	readonly share: number;
	readonly previous: Int32Array;
}

/** Reserved itineraries remain stable across local demolition and scoped edits. */
export interface Demand {
	readonly anchors: readonly number[];
	readonly spine: ReadonlySet<number>;
	readonly trips: readonly Trip[];
}

const halfVolume = 12;
const gradePenalty = 2;
const gateCount = 4;
const spineLinks = 2;
const catchment = { maximum: 32, frontage: 0.23, primary: 0.65, secondary: 0.35 };
const local = { walks: 9, frontage: 24, length: 32 };

/** Measures potential demand before street closures and identifies the marked through routes. */
export function routeDemand(graph: Graph, lands: readonly Landmass[], mesh: GridMesh): Demand {
	const destinations = new Set<Junction>();
	for (const land of lands) for (const hub of hubs(land, mesh)) destinations.add(hub);
	for (const node of graph.nodes) if (node.landing) destinations.add(node);
	const stops = [...destinations];
	const trees = stops.map(walkingDistances(graph, resistance));
	const spine = new Set<number>();
	trees.forEach(({ previous, distances }, i) => {
		for (const stop of stops.slice(i + 1)) travel(graph, stop.index, previous, 1);
		const nearest = stops.filter((node, j) => i !== j && Number.isFinite(distances[node.index]));
		nearest.sort((first, last) => distances[first.index] - distances[last.index]);
		for (const node of nearest.slice(0, spineLinks)) travel(graph, node.index, previous, 0, spine);
	});
	const trips: Trip[] = [];
	for (const node of graph.nodes) {
		if (!node.links.length || destinations.has(node)) continue;
		const [first, second] = closestTrees(node.index, trees);
		const { fronts, weight } = frontage(node);
		const reserve = ({ previous }: WalkTree, fraction: number) => {
			const share = weight * fraction;
			travel(graph, node.index, previous, share * fronts.length);
			trips.push({ origin: node.index, fronts, previous, share });
		};
		if (first) reserve(first, catchment.primary);
		if (second) reserve(second, catchment.secondary);
	}
	return { anchors: stops.map((node) => node.index), spine, trips };
}

/** Adds departures from the built fronts to a fresh copy of the original traffic. */
export function addResidents(graph: Graph, demand: Demand, built: readonly boolean[]): void {
	for (const { origin, previous, share, fronts } of demand.trips) {
		const count = fronts.filter((index) => built[index]).length;
		if (count) travel(graph, origin, previous, count * share);
	}
}

/** Includes short trips on all surviving links, then saturates each volume independently. */
export function finishDemand(graph: Graph): void {
	for (const edge of graph.edges) {
		if (!edge.open || edge.rank === 'bridge') continue;
		if (edge.rank === 'quay') addPromenade(edge);
		const sides = edge.other < 0 ? 1 : 2;
		const trips = (sides * Math.min(edge.length, local.frontage)) / local.length;
		edge.flow += trips;
		edge.from.flow += trips;
		edge.to.flow += trips;
	}
	for (const collection of [graph.nodes, graph.edges]) {
		for (const item of collection) item.flow = item.flow / (item.flow + halfVolume);
	}
}

function addPromenade(edge: Link): void {
	edge.flow += local.walks;
	edge.to.flow += local.walks;
	const incoming = edge.from.links.some((link) => link.rank === 'quay' && link.to === edge.from);
	if (!incoming) edge.from.flow += local.walks;
}

function travel(
	graph: Graph,
	origin: number,
	previous: Int32Array,
	volume: number,
	spine?: Set<number>
): void {
	let node = graph.nodes[origin];
	if (previous[origin] < 0) return;
	node.flow += volume;
	while (previous[node.index] >= 0) {
		const edge = graph.edges[previous[node.index]];
		spine?.add(edge.index);
		edge.flow += volume;
		node = across(edge, node);
		node.flow += volume;
	}
}

function closestTrees(index: number, trees: WalkTree[]) {
	let first: WalkTree | undefined;
	let second: WalkTree | undefined;
	for (const tree of trees) {
		const value = tree.distances[index];
		if (!Number.isFinite(value)) continue;
		if (!first || value < first.distances[index]) {
			second = first;
			first = tree;
			continue;
		}
		if (!second || value < second.distances[index]) second = tree;
	}
	return [first, second];
}

/** Short raster segments divide the same quay demand instead of multiplying its catchment. */
function frontage(node: Vertex) {
	const cells = new Set<number>();
	let length = 0;
	for (const link of node.links) {
		if (link.cell >= 0) cells.add(link.cell);
		if (link.other >= 0) cells.add(link.other);
		length += link.length / 2;
	}
	const weight = Math.min(1, length / catchment.maximum) * catchment.frontage;
	return { fronts: [...cells], weight };
}

function resistance(edge: Street): number {
	const climb = Math.min(1, edge.slope * gradePenalty);
	return edge.length * rankProfile[edge.rank].resistance * (1 + climb);
}

function hubs({ nodes }: Landmass, mesh: GridMesh): Set<Junction> {
	const districts = new Map<number, Junction[]>();
	const boundary: Junction[] = [];
	const record = (cell: number, node: Junction) => {
		if (cell < 0) return;
		const index = mesh.district[cell];
		const sites = districts.get(index) ?? [];
		sites.push(node);
		districts.set(index, sites);
	};
	for (const node of nodes) {
		if (node.links.some((link) => link.side >= 0 && link.other < 0)) boundary.push(node);
		for (const edge of node.links) {
			record(edge.cell, node);
			record(edge.other, node);
		}
	}
	const chosen = new Set<Junction>();
	for (const sites of districts.values()) {
		const mean = center(sites.map((site) => site.point));
		chosen.add(bestSite(sites, (point) => -distance(point, mean)));
	}
	const gates = boundary.length >= gateCount ? boundary : nodes;
	for (let i = 0; i < Math.min(gateCount, gates.length); i++) {
		const stops = [...chosen];
		chosen.add(
			bestSite(gates, (point) => Math.min(...stops.map((site) => distance(site.point, point))))
		);
	}
	return chosen;
}

function bestSite(sites: readonly Junction[], score: (point: Point) => number): Junction {
	let best = sites[0];
	let value = -Infinity;
	for (const node of sites) {
		const candidate = score(node.point);
		if (candidate <= value) continue;
		best = node;
		value = candidate;
	}
	return best;
}
