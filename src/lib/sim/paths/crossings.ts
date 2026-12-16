/** Builds a minimum spanning forest of feasible crossings, then closes expensive detours. */

import { distance, type Edge } from '../grid/planar-geometry.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { type Approach, bridgeAxis, ramp } from './bridge-axis.ts';
import { type BridgeDeck, fitDeck } from './bridge-deck.ts';
import { bridgeSites, type Crossing, type Site } from './bridge-sites.ts';
import { weld } from './dry-streets.ts';
import { Forest } from './forest.ts';
import type { Bank } from './landmasses.ts';
import type { PathsInputs } from './path-options.ts';
import { direction } from './planar-axis.ts';
import { addLink, addVertex, type Graph, type Street, type Vertex } from './street-graph.ts';
import { walkingDistances } from './walking-distance.ts';

/** Feasible crossing before final seating at the demand-dependent street centers. */
export interface CrossingPlan {
	readonly index: number;
	readonly deck: BridgeDeck;
	readonly axes: Edge;
	/** Radius in meters reserved for each ramp and its flared margins. */
	readonly rampReserve: number;
}

const separation = 65;
const length = (edge: Street) => edge.length;

/** Inserts required bridgeheads first, then optional shortcuts, even on one landmass. */
export function connectBanks(
	graph: Graph,
	lands: Bank[],
	surface: TerrainSurface,
	inputs: PathsInputs
): {
	readonly crossings: CrossingPlan[];
	readonly unreachable: number;
} {
	const forest = new Forest(lands.length);
	const pairs = bridgeSites(graph, surface, inputs.bridgeSpan);
	const crossings: CrossingPlan[] = [];
	const connected = ({ start, end }: Crossing) =>
		forest.root(start.edge.from.land) === forest.root(end.edge.from.land);
	for (const pair of pairs) {
		if (connected(pair)) continue;
		const deck = survey(surface, pair, inputs);
		if (!deck) continue;
		forest.join(pair.start.edge.from.land, pair.end.edge.from.land);
		crossings.push(insert(graph, lands, pair, deck));
	}
	const unreachable = Math.max(0, lands.length - 1 - crossings.length);
	let routes = walkingDistances(graph, length);
	for (const pair of pairs) {
		if (!connected(pair) || crossings.some(({ index }) => tooClose(graph.edges[index], pair)))
			continue;
		const deck = survey(surface, pair, inputs);
		if (!deck || shortWalk(routes, pair, deck.span * inputs.detourThreshold)) continue;
		crossings.push(insert(graph, lands, pair, deck));
		routes = walkingDistances(graph, length);
	}
	return { crossings, unreachable };
}

function survey(
	surface: TerrainSurface,
	{ start, end }: Crossing,
	inputs: PathsInputs
): BridgeDeck | undefined {
	const chord = (from: Site, to: Site): Approach => ({
		point: from.point,
		axis: direction(from.point, to.point),
		available: ramp
	});
	const first = chord(start, end);
	const last = chord(end, start);
	const fit = (left: Approach, right: Approach) =>
		fitDeck(surface, bridgeAxis(left, right, inputs.bridgeWidth), inputs);
	if (start.available || end.available) {
		const aligned = fit(start.available ? start : first, end.available ? end : last);
		if (aligned) return aligned;
	}
	return fit(first, last);
}

function tooClose(edge: Street, { start, end }: Crossing): boolean {
	return [edge.from, edge.to].some(
		({ point }) =>
			distance(start.point, point) < separation || distance(end.point, point) < separation
	);
}

/** Price both partial links before deciding whether to split them. */
function shortWalk(
	routes: ReturnType<typeof walkingDistances>,
	{ start, end }: Crossing,
	limit: number
): boolean {
	for (const from of [start.edge.from, start.edge.to]) {
		const { distances } = routes(from);
		const prefix = distance(start.point, from.point);
		const reachable = (to: Vertex) =>
			prefix + distances[to.index] + distance(to.point, end.point) <= limit;
		if (reachable(end.edge.from) || reachable(end.edge.to)) return true;
	}
	return false;
}

function insert(
	graph: Graph,
	lands: Bank[],
	{ start, end }: Crossing,
	deck: BridgeDeck
): CrossingPlan {
	const from = landing(graph, lands, start);
	const to = landing(graph, lands, end);
	from.landing = true;
	to.landing = true;
	const edge = addLink(graph, from, to, 'bridge', { slope: deck.grade });
	edge.length = deck.span;
	return {
		index: edge.index,
		deck,
		axes: [start.axis, end.axis],
		rampReserve: ramp + deck.width / 2
	};
}

function landing(graph: Graph, lands: Bank[], { point, edge, samples }: Site): Vertex {
	const { from, to } = edge;
	if (distance(point, from.point) < weld) return from;
	if (distance(point, to.point) < weld) return to;
	const node = addVertex(graph, point);
	node.land = from.land;
	lands[node.land].nodes.push(node);
	to.links.splice(to.links.indexOf(edge), 1);
	edge.to = node;
	edge.length = distance(from.point, point);
	node.links.push(edge);
	const rest = addLink(graph, node, to, edge.rank, edge);
	for (const sample of samples) {
		if (sample.edge === edge && distance(from.point, sample.point) > edge.length)
			sample.edge = rest;
	}
	return node;
}
