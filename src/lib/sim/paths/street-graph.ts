/** Builds undirected links in the orientation of their first owning half-edge. */

import { distance, type Point } from '../grid/planar-geometry.ts';

/** Spatial and routing data shared by all incident streets. */
export interface Junction {
	/** Address in the node array. The initial range matches Grid vertices. */
	readonly index: number;
	/** World XZ in meters. */
	readonly point: Point;
	/** Both entering and leaving streets, including closed lanes. */
	readonly links: readonly Street[];
	/** Dry component before crossings, or -1 outside the retained graph. */
	readonly land: number;
	/** True at a surveyed bridgehead. */
	readonly landing: boolean;
	/** Locally saturated demand in [0, 1). */
	readonly flow: number;
	/** Corner or landing reservation in meters. */
	readonly radius: number;
}

/** One street or bridge, traversable in either direction when open. */
export interface Street {
	/** Address in the edge and width arrays. */
	readonly index: number;
	/** Stable address used by a scoped edit. */
	readonly key: string;
	/** Origin of the oriented centerline. */
	readonly from: Junction;
	/** End of the oriented centerline. */
	readonly to: Junction;
	/** Grid half-edge indices, -1 where absent. */
	readonly side: number;
	readonly twin: number;
	/** Left and right cell indices, -1 where absent. */
	readonly cell: number;
	readonly other: number;
	/** Hierarchy of the public right of way. */
	readonly rank: 'lane' | 'walk' | 'corridor' | 'quay' | 'bridge';
	/** Travel surface after applying the grade limit. */
	readonly profile: 'walk' | 'stair';
	/** Horizontal length in meters and peak rise per meter. */
	readonly length: number;
	readonly slope: number;
	/** Locally saturated demand in [0, 1). */
	readonly flow: number;
	/** False for a lane absorbed into a superblock. */
	readonly open: boolean;
}

/** Indexed walking graph. Incident links and endpoints share object identity. */
export interface PathNetwork {
	readonly nodes: readonly Junction[];
	readonly edges: readonly Street[];
}

type Writable<T> = { -readonly [Key in keyof T]: T[Key] };
/** A junction under construction, private to one planning stage. */
export interface Vertex extends Writable<Junction> {
	links: Link[];
}
/** A street under construction, private to one planning stage. */
export interface Link extends Writable<Street> {
	from: Vertex;
	to: Vertex;
}
/** Unpublished graph. Only a stage's own graph may be modified. */
export interface Graph {
	nodes: Vertex[];
	edges: Link[];
}

/** Allocates the next sequential vertex, preserving the original Grid indices. */
export function addVertex(graph: Graph, point: Point): Vertex {
	const index = graph.nodes.length;
	const node: Vertex = { index, point, land: -1, landing: false, radius: 0, flow: 0, links: [] };
	graph.nodes.push(node);
	return node;
}

/** Appends an undirected connection and records both adjacencies together. */
export function addLink(
	graph: Graph,
	from: Vertex,
	to: Vertex,
	rank: Street['rank'],
	{ cell = -1, other = -1, side = -1, twin = -1, slope = 0 }: Partial<Street> = {}
): Link {
	const edge: Link = {
		index: graph.edges.length,
		key: '',
		from,
		to,
		cell,
		other,
		side,
		twin,
		rank,
		slope,
		length: distance(from.point, to.point),
		open: true,
		profile: 'walk',
		flow: 0
	};
	attach(graph, edge);
	return edge;
}

/** Gives a later stage independent links, including new sequential indices after pruning. */
export function forkGraph(source: PathNetwork): Graph {
	const nodes: Vertex[] = source.nodes.map((node) => ({ ...node, links: [] }));
	const graph: Graph = { nodes, edges: [] };
	for (const edge of source.edges) {
		const from = nodes[edge.from.index];
		const to = nodes[edge.to.index];
		attach(graph, { ...edge, index: graph.edges.length, from, to });
	}
	return graph;
}

/** Returns the far endpoint from either side of an incident street. */
export function across(edge: Link, node: Vertex): Vertex;
/** Read-only overload for a published street. */
export function across(edge: Street, node: Junction): Junction;
/** Preserves the identity of the opposite endpoint. */
export function across(edge: Street, node: Junction): Junction {
	return edge.to === node ? edge.from : edge.to;
}

/** Seals all public references after the final routing mutation. */
export function publishGraph(graph: Graph): PathNetwork {
	for (const node of graph.nodes) {
		Object.freeze(node.point);
		Object.freeze(node.links);
		Object.freeze(node);
	}
	for (const edge of graph.edges) Object.freeze(edge);
	Object.freeze(graph.nodes);
	Object.freeze(graph.edges);
	return Object.freeze(graph);
}

function attach(graph: Graph, edge: Link): void {
	graph.edges.push(edge);
	edge.from.links.push(edge);
	edge.to.links.push(edge);
}
