/** Identifies substantial dry components and rejects isolated flood scraps before routing. */

import { type Point, turn } from '../grid/planar-geometry.ts';
import { across, type Graph, type Junction, type Vertex } from './street-graph.ts';

/** A retained dry component before crossings, including any subsequently inserted landings. */
export interface Landmass {
	/** Vertices in this component. */
	readonly nodes: readonly Junction[];
	/** Enclosed dry area in square meters. */
	readonly area: number;
	/** Indices of the incident Grid cells. */
	readonly cells: ReadonlySet<number>;
}

/** Mutable only while inserting new bridgeheads. */
export interface Bank extends Landmass {
	readonly nodes: Vertex[];
}

const minimumArea = 100;
const minimumCells = 2;

/** Prunes links, retaining the original vertex indices for half-edge reservations. */
export function landmasses(graph: Graph): Bank[] {
	const visited = new Uint8Array(graph.nodes.length);
	const lands: Bank[] = [];
	for (const node of graph.nodes) {
		if (visited[node.index] || !node.links.length) continue;
		const { bank, shore } = component(node, visited);
		if (shore && (bank.area < minimumArea || bank.cells.size < minimumCells)) continue;
		for (const vertex of bank.nodes) vertex.land = lands.length;
		lands.push(bank);
	}
	graph.edges = graph.edges.filter((edge) => edge.from.land >= 0);
	for (const node of graph.nodes) if (node.land < 0) node.links.length = 0;
	return lands;
}

/** The signed boundary sum excludes interior streets and counts each dry fragment once. */
function component(origin: Vertex, visited: Uint8Array): { bank: Bank; shore: boolean } {
	const nodes = [origin];
	const cells = new Set<number>();
	const reference: Point = origin.point;
	let area = 0;
	let shore = false;
	visited[origin.index] = 1;
	for (const node of nodes) {
		node.links.forEach((link) => {
			const neighbor = across(link, node);
			if (link.rank === 'quay') shore = true;
			cells.add(link.cell);
			if (link.other >= 0) cells.add(link.other);
			else if (node === link.from) area += turn(reference, node.point, neighbor.point) / 2;
			if (visited[neighbor.index]) return;
			nodes.push(neighbor);
			visited[neighbor.index] = 1;
		});
	}
	return { bank: { nodes, cells, area }, shore };
}
