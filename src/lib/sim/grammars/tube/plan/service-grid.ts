/** Routing graph of one chart: half-bay lanes times storeys, with the travel axis as a state. */

import type { Vec2 } from '../../../ports.ts';
import type { TubeTier } from '../core/tube-types.ts';
import { COLLECTOR } from './ring-collector.ts';
import type { WeightedAdjacency } from './shortest-path-tree.ts';
import type { SpaceReservations } from './space-reservations.ts';
import { liftPath, type WallChart } from './wall-charts.ts';

/** Room for ducts in front of the skin. */
export interface ServiceDepth {
	/** Distance of all duct axes from the wall in meters. */
	readonly z: number;
	/** Largest duct radius that fits between skin and frame. */
	readonly limit: number;
}

/** Nodes of one chart; node `lane * levels + level` lies on a lane just above a floor. */
export interface ServiceGrid extends ServiceDepth {
	readonly chart: WallChart;
	/** Heights of all levels in tier-local meters. */
	readonly heights: readonly number[];
	readonly nodeCount: number;
	readonly edges: GridEdges;
	/** Links that another part occupies. */
	readonly isBlocked: Uint8Array;
}

/** Directed edges between states in CSR order; the origin is the last state. */
export interface GridEdges {
	readonly start: Int32Array;
	readonly target: Int32Array;
	/** Undirected link that the edge travels along. */
	readonly link: Int32Array;
	/** Length and bend costs in meters. */
	readonly cost: Float64Array;
	/** `1` for links out of the roof and `-1` for links out of the ground. */
	readonly terminal: Int8Array;
}

interface Edge {
	readonly from: number;
	readonly target: number;
	readonly link: number;
	readonly cost: number;
	readonly terminal: number;
}

/** Both ends of a link on the chart. */
type LinkSpan = readonly [from: Vec2, to: Vec2];

/** Height of a header above its floor in meters; it passes over beams, ties and decks. */
const HEADER = 0.6;
/** Cost of a bend in meters and factor on horizontal meters. */
const BEND = 5;
const LATERAL = 1.25;
/** Radius with which lanes are tested before their sizes are known, in meters. */
const PROBE = 0.24;
/** Height at which ducts are tested above the ground in meters. */
const GROUND = 0.1;

/** Builds the graph of one chart around everything that was claimed before. */
export function buildGrid(
	tier: TubeTier,
	chart: WallChart,
	{ z, limit }: ServiceDepth,
	reservations: SpaceReservations
): ServiceGrid | undefined {
	const storeys = tier.facadeStoreys.filter(({ height }) => height > HEADER * 2);
	if (chart.lanes.length < 2 || storeys.length < 2) return undefined;
	const heights = storeys.map(({ y0 }) => y0 + HEADER);
	const radius = Math.min(limit, PROBE);
	const isBlocked = linkSpans(tier, chart, heights).map((span) => {
		const path = liftPath(chart, span, z);
		const capsules = path.slice(1).map((to, i) => ({ from: path[i], to, radius }));
		return !reservations.isFree({ group: 'probe', capsules, joins: [COLLECTOR] });
	});
	const nodeCount = chart.lanes.length * heights.length;
	const edges = compactEdges(gridEdges(chart, heights), nodeCount * 2 + 1);
	return {
		chart,
		heights,
		z,
		limit,
		nodeCount,
		edges,
		isBlocked: Uint8Array.from(isBlocked, Number)
	};
}

/** CSR graph with the weights that `weigh` gives to every edge. */
export function weightedGrid(
	{ edges }: ServiceGrid,
	weigh: (edge: number) => number
): WeightedAdjacency {
	const edgeWeight = Float64Array.from(edges.cost, (_, i) => weigh(i));
	return { edgeStart: edges.start, edgeTarget: edges.target, edgeWeight };
}

/** Chart position of a node. */
export function pointOf({ chart, heights }: ServiceGrid, node: number): Vec2 {
	const lane = chart.lanes[Math.floor(node / heights.length)];
	return [lane.s, heights[node % heights.length]];
}

/** Links: per node one upward and one sideways, then one to the ground and roof per lane. */
function linkSpans({ height }: TubeTier, chart: WallChart, heights: readonly number[]): LinkSpan[] {
	const inner = chart.lanes.flatMap(({ s }, lane) =>
		heights.flatMap((y, level): LinkSpan[] => [
			[
				[s, y],
				[s, heights[level + 1] ?? y]
			],
			[
				[s, y],
				[sideStep(chart, lane) ?? s, y]
			]
		])
	);
	const outer = chart.lanes.flatMap(({ s }): LinkSpan[] => [
		[
			[s, heights[0]],
			[s, GROUND]
		],
		[
			[s, heights[heights.length - 1]],
			[s, height]
		]
	]);
	return [...inner, ...outer];
}

function gridEdges(chart: WallChart, heights: readonly number[]): Edge[] {
	const levels = heights.length;
	const origin = chart.lanes.length * levels * 2;
	return chart.lanes.flatMap(({ s }, lane) => {
		const next = sideStep(chart, lane);
		const terminals = [
			{ level: 0, terminal: -1 },
			{ level: levels - 1, terminal: 1 }
		].map(({ level, terminal }, i): Edge => {
			const target = (lane * levels + level) * 2;
			return { from: origin, target, link: origin + lane * 2 + i, cost: 0, terminal };
		});
		const inner = heights.flatMap((y, level): Edge[] => {
			const node = lane * levels + level;
			const up = level + 1 < levels ? linkEdges(node, node + 1, 0, heights[level + 1] - y) : [];
			if (next === undefined) return up;
			const neighbor = ((lane + 1) % chart.lanes.length) * levels + level;
			return [...up, ...linkEdges(node, neighbor, 1, Math.abs(next - s) * LATERAL)];
		});
		return [...terminals, ...inner];
	});
}

/** Both directions of one link from both travel states: `0` upright, `1` sideways. */
function linkEdges(first: number, second: number, axis: 0 | 1, length: number): Edge[] {
	const base = { link: first * 2 + axis, terminal: 0 };
	return [
		[first, second],
		[second, first]
	].flatMap(([from, to]) =>
		[0, 1].map((state): Edge => {
			const cost = length + (state === axis ? 0 : BEND);
			return { ...base, from: from * 2 + state, target: to * 2 + axis, cost };
		})
	);
}

/** Chart position of the next lane, unrolled past the seam of a drum. */
function sideStep({ lanes, length, isPeriodic }: WallChart, lane: number): number | undefined {
	const next = lanes[lane + 1]?.s;
	if (next !== undefined) return next;
	return isPeriodic ? lanes[0].s + length : undefined;
}

function compactEdges(edges: readonly Edge[], stateCount: number): GridEdges {
	const sorted = edges.toSorted((a, b) => a.from - b.from);
	const start = new Int32Array(stateCount + 1);
	for (const { from } of sorted) start[from + 1]++;
	for (let i = 0; i < stateCount; i++) start[i + 1] += start[i];
	return {
		start,
		target: Int32Array.from(sorted, ({ target }) => target),
		link: Int32Array.from(sorted, ({ link }) => link),
		cost: Float64Array.from(sorted, ({ cost }) => cost),
		terminal: Int8Array.from(sorted, ({ terminal }) => terminal)
	};
}
