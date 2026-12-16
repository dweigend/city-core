/** Publishes traffic on reserved streets without mutating earlier planning stages. */

import { freezeSet } from '../value-validation.ts';
import { type Bridge, type Bridgehead, bridgeheads } from './bridge-seats.ts';
import { addResidents, finishDemand } from './demand.ts';
import type { Landmass } from './landmasses.ts';
import type { Design, Routes } from './path-plan.ts';
import { forkGraph, type Junction, type PathNetwork, publishGraph } from './street-graph.ts';

/** Routed graph and its anchors, with edge and node indices local to this snapshot. */
export interface PathTraffic {
	readonly network: PathNetwork;
	/** Substantial dry components before bridging. */
	readonly lands: readonly Landmass[];
	/** District centers, gates and bridgeheads used for demand. */
	readonly anchors: readonly Junction[];
	/** Edge indices of the through walks between nearby anchors. */
	readonly spine: ReadonlySet<number>;
	/** Accepted crossings and fitted approaches. */
	readonly bridges: readonly Bridge[];
	readonly bridgeheads: readonly Bridgehead[];
	/** Additional components still disconnected after all feasible crossings. */
	readonly unreachable: number;
	/** New degree-one junctions after merging. */
	readonly deadEnds: number;
}

/** Rebinds all landmarks to the final graph so a caller can follow references directly. */
export function traffic(
	routes: Routes,
	layout: Pick<PathTraffic, 'network' | 'bridges' | 'deadEnds'>
): PathTraffic {
	const { network, bridges } = layout;
	const { demand, unreachable, source } = routes;
	const lands = routes.lands.map(({ area, cells, nodes }) =>
		Object.freeze({
			area,
			cells: freezeSet(cells),
			nodes: Object.freeze(nodes.map((node) => network.nodes[node.index]))
		})
	);
	const anchors = demand.anchors.map((index) => network.nodes[index]);
	return Object.freeze({
		...layout,
		unreachable,
		lands: Object.freeze(lands),
		anchors: Object.freeze(anchors),
		spine: freezeSet(demand.spine),
		bridgeheads: bridgeheads(network, bridges, source.surface)
	});
}

/** Adds residential trips once for the unedited blocks. Street rights of way never change. */
export function residentialTraffic(
	{ plan, routes }: Design,
	built: readonly boolean[]
): PathTraffic {
	const graph = forkGraph(plan.network);
	for (const node of graph.nodes) node.flow = routes.graph.nodes[node.index].flow;
	for (const edge of graph.edges) edge.flow = routes.graph.edges[edge.index].flow;
	addResidents(graph, routes.demand, built);
	finishDemand(graph);
	const network = publishGraph(graph);
	const bridges = plan.bridges.map((bridge) =>
		Object.freeze({
			...bridge,
			edge: network.edges[bridge.edge.index]
		})
	);
	return traffic(routes, { network, bridges: Object.freeze(bridges), deadEnds: plan.deadEnds });
}
