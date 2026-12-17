/** Caches dry topology, routed demand, street reservations and protected edits separately. */

import type { GridMesh } from '../grid/grid-mesh.ts';
import { area, edgeKey, type Ring, tolerance } from '../grid/planar-geometry.ts';
import type { Port } from '../ports.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { freezeSet } from '../value-validation.ts';
import { seatBridges } from './bridge-seats.ts';
import { connectBanks } from './crossings.ts';
import { finishDemand, routeDemand } from './demand.ts';
import { dryStreets } from './dry-streets.ts';
import { landmasses } from './landmasses.ts';
import type { PathScope, PathsInputs } from './path-options.ts';
import { type PathTraffic, traffic } from './path-traffic.ts';
import { forkGraph, type Graph, publishGraph, type Street } from './street-graph.ts';
import { streetPorts } from './street-ports.ts';
import { type StreetWidth, streetWidth } from './street-widths.ts';
import { superblocks } from './superblocks.ts';

/** All path reservations for the current Grid, including any scoped width replacement. */
export interface PathPlan extends PathTraffic {
	/** Public widths in meters indexed by street. */
	readonly widths: readonly StreetWidth[];
	/** Representative cell index per superblock. */
	readonly groups: readonly number[];
	/** Open streets incident to each cell. */
	readonly fronts: readonly (readonly Street[])[];
	/** Derived dry ground docking ports along open street flanks. */
	readonly ports: readonly Port[];
	/** Locally resized edge indices and their incident cells. */
	readonly changed: ReadonlySet<number>;
	readonly cells: ReadonlySet<number>;
}

type Topology = ReturnType<typeof topology>;
/** Routed design before local demand and width fitting. */
export type Routes = ReturnType<typeof route>;
/** Internal design shared with City. Retains the original reservations during local edits. */
export type Design = ReturnType<typeof design>;
/** Current design and its public view for the two content layers. */
export interface Planning {
	readonly base: Design;
	readonly plan: PathPlan;
	readonly scope?: PathScope;
}

const routingKeys = ['bridgeWidth', 'bridgeSpan', 'detourThreshold', 'maxGrade'] as const;

/** A pull cache, keyed by snapshot identity and the inputs consumed by each stage. */
export class PathCache {
	private source?: Topology;
	private routes?: Routes;
	private layout?: Design;
	private result?: Planning;

	/** Derives only the stages downstream of a changed input. */
	read(
		mesh: GridMesh,
		surface: TerrainSurface,
		seed: number,
		inputs: PathsInputs,
		scope?: PathScope
	): Planning {
		if (mesh !== this.source?.mesh || surface !== this.source.surface)
			this.source = topology(mesh, surface);
		const last = this.routes;
		const reroute =
			last?.source !== this.source || routingKeys.some((key) => last.inputs[key] !== inputs[key]);
		this.routes = reroute ? route(this.source, inputs) : last;
		if (
			this.layout?.routes !== this.routes ||
			this.layout.seed !== seed ||
			this.layout.inputs !== inputs
		)
			this.layout = design(this.routes, inputs, seed);
		if (this.result?.base !== this.layout || this.result.scope !== scope) {
			const plan = scope ? resize(this.layout, scope) : this.layout.plan;
			this.result = { base: this.layout, plan, scope };
		}
		return this.result;
	}
}

function topology(mesh: GridMesh, surface: TerrainSurface) {
	const graph = dryStreets(mesh, surface);
	const lands = landmasses(graph);
	const rings: Ring[] = mesh.cellKeys.map((_, cell) => {
		const vertices = mesh.cellVertex.subarray(mesh.cellStart[cell], mesh.cellStart[cell + 1]);
		return Object.freeze(Array.from(vertices, (index) => graph.nodes[index].point));
	});
	const indices = new Map(mesh.cellKeys.map((key, index) => [key, index]));
	const spans = rings.map((ring) => Math.sqrt(area(ring)));
	return { graph, lands, mesh, surface, rings, indices, spans };
}

function route(source: Topology, inputs: PathsInputs) {
	const { mesh, surface } = source;
	const graph = forkGraph(source.graph);
	const lands = source.lands.map((land) => ({
		...land,
		nodes: land.nodes.map((node) => graph.nodes[node.index])
	}));
	const { crossings, unreachable } = connectBanks(graph, lands, surface, inputs);
	for (const edge of graph.edges) {
		const { from, to } = edge;
		const keys = [mesh.vertexKeys[from.index], mesh.vertexKeys[to.index]];
		const original = edge.side >= 0 && keys.every((key) => key !== undefined);
		edge.key = original ? keys.sort().join('|') : edgeKey([from.point, to.point]);
		edge.profile = edge.slope > inputs.maxGrade + tolerance ? 'stair' : 'walk';
	}
	const demand = routeDemand(graph, lands, mesh);
	return { source, inputs, graph, lands, crossings, unreachable, demand };
}

function design(routes: Routes, inputs: PathsInputs, seed: number) {
	const { rings, spans, surface } = routes.source;
	const graph = forkGraph(routes.graph);
	const groups = superblocks(graph, rings, inputs.superblock, seed);
	finishDemand(graph);
	const deadEnds = corners(graph, inputs, routes);
	const fronts = rings.map(() => [] as Street[]);
	const streets = new Map<string, Street>();
	for (const edge of graph.edges) {
		if (!edge.open || edge.cell < 0) continue;
		streets.set(edge.key, edge);
		fronts[edge.cell].push(edge);
		if (edge.other >= 0) fronts[edge.other].push(edge);
	}
	const width = (edge: Street, override?: number) =>
		streetWidth(
			edge,
			inputs,
			seed,
			Math.min(spans[edge.cell] ?? Infinity, spans[edge.other] ?? Infinity),
			override
		);
	const widths = Object.freeze(graph.edges.map((edge) => width(edge)));
	const bridges = seatBridges(graph, routes.crossings, widths, surface, inputs);
	const network = publishGraph(graph);
	const shared = { network, bridges, deadEnds, groups: Object.freeze(groups), widths };
	const plan: PathPlan = Object.freeze({
		...traffic(routes, shared),
		...shared,
		fronts: Object.freeze(fronts.map((list) => Object.freeze(list))),
		ports: streetPorts(network, widths, surface),
		changed: emptySet,
		cells: emptySet
	});
	return { routes, inputs, seed, plan, streets, width };
}

function corners(graph: Graph, inputs: PathsInputs, routes: Routes): number {
	let deadEnds = 0;
	for (const node of graph.nodes) {
		const degree = node.links.filter((edge) => edge.open).length;
		if (node.links.length > 1 && degree === 1) deadEnds++;
		node.radius = inputs.plazaRadius * Math.max(node.flow, degree >= 3 ? 0.35 : 0);
	}
	for (const { index, rampReserve } of routes.crossings) {
		const { from, to } = graph.edges[index];
		from.radius = Math.max(from.radius, rampReserve);
		to.radius = Math.max(to.radius, rampReserve);
	}
	return deadEnds;
}

function resize(base: Design, scope: PathScope): PathPlan {
	const widths = base.plan.widths.slice();
	const changed = new Set<number>();
	const cells = new Set<number>();
	for (const key of scope.edges) {
		const edge = base.streets.get(key);
		if (!edge) continue;
		widths[edge.index] = base.width(edge, scope.width);
		changed.add(edge.index);
		cells.add(edge.cell);
		if (edge.other >= 0) cells.add(edge.other);
	}
	const nextWidths = Object.freeze(widths);
	const ports = changed.size
		? streetPorts(base.plan.network, nextWidths, base.routes.source.surface)
		: base.plan.ports;
	return Object.freeze({
		...base.plan,
		widths: nextWidths,
		ports,
		changed: freezeSet(changed),
		cells: freezeSet(cells)
	});
}

const emptySet = freezeSet<number>([]);
