/** Selects marked pedestrian walks without changing the underlying public street network. */

import { MathUtils } from 'three/webgpu';
import { across, type Junction, type Street } from '../sim/paths/street-graph.ts';
import type { StreetWidth } from '../sim/paths/street-widths.ts';
import { walkingDistances } from '../sim/paths/walking-distance.ts';
import type { FlowView } from './flow-view.ts';

/** Mask codes in the red channel, and tread direction in the blue channel. */
export const ink = { stone: 16, plaza: 56, minor: 112, major: 208 } as const;
export const stairs = { first: 192, steps: 63, pitch: 0.72 } as const;

/** A ribbon has a fixed paint code and a half-width in meters. */
export interface Band {
	readonly half: number;
	readonly code: number;
}

const volume = { major: 0.62, minor: 0.4 };
const sidewalk = { maximum: 1.2, share: 0.3 };

/** Sets aside an unmarked sidewalk on both sides. */
export function ribbonLimit({ left, right }: StreetWidth): number {
	const half = (left + right) / 2;
	return half - Math.min(sidewalk.maximum, half * sidewalk.share);
}

/** Chooses the hierarchy and width at the original design, before local street edits. */
export function selectRibbons(view: FlowView): Map<Street, Band> {
	const chosen = new Map<Street, Band>();
	const arrivals = new Set(view.bridgeheads.map((head) => head.street));
	for (const edge of view.network.edges) {
		if (!edge.open || edge.rank === 'bridge') continue;
		const band = ribbon(
			edge,
			view.original.widths[edge.index],
			arrivals.has(edge),
			view.spine.has(edge.index)
		);
		if (band) chosen.set(edge, band);
	}
	for (const cell of view.city?.remnants ?? []) bypassRemnant(view, cell, chosen);
	prune(view, chosen);
	return chosen;
}

/** Removes dangling markings and reconnects indispensable bridge approaches inland. */
export function prune(
	view: FlowView,
	chosen: Map<Street, Band>,
	held: ReadonlySet<Junction> = new Set()
): void {
	const arrivals = new Set(view.bridgeheads.map((head) => head.street));
	const queue = view.network.nodes.slice();
	for (const node of queue) {
		if (node.landing || held.has(node)) continue;
		const arms = node.links.filter((edge) => chosen.has(edge));
		if (arms.length !== 1 || arrivals.has(arms[0]) || gateway(view, node, arms[0])) continue;
		chosen.delete(arms[0]);
		queue.push(across(arms[0], node));
	}
	for (const edge of arrivals) reconnect(view, chosen, held, edge);
}

/** Identifies squares on the original plan, so a local demolition never moves a through walk. */
export function civic(view: FlowView, edge: Street): boolean {
	return view.squares.has(edge.cell) || view.squares.has(edge.other);
}

/** Target half-width in meters for a major ribbon, including bridge approaches. */
export function majorHalfWidth(flow: number): number {
	return 2 + MathUtils.clamp((flow - 0.6) / 0.3, 0, 1);
}

function ribbon(
	edge: Street,
	width: StreetWidth,
	approach: boolean,
	marked: boolean
): Band | undefined {
	const { rank, flow } = edge;
	const major = approach || rank === 'corridor' || (rank !== 'quay' && flow >= volume.major);
	const minor = marked || rank === 'walk' || rank === 'quay' || flow >= volume.minor;
	if (!major && !minor) return;
	const half = major ? majorHalfWidth(flow) : 0.9 + 0.6 * MathUtils.clamp((flow - 0.4) / 0.4, 0, 1);
	return { half: Math.min(half, ribbonLimit(width)), code: major ? ink.major : ink.minor };
}

function gateway(view: FlowView, node: Junction, street: Street): boolean {
	if (street.other < 0) return false;
	const seam = street.rank === 'corridor' || street.rank === 'walk';
	return node.links.some((edge) => civic(view, edge) || (seam && edge.other < 0));
}

function bypassRemnant(view: FlowView, cell: number, chosen: Map<Street, Band>): void {
	const edges = view.plan.fronts[cell].map((front) => view.network.edges[front.index]);
	if (!edges.some((edge) => edge.side < 0) || !edges.some((edge) => edge.other >= 0)) return;
	if (edges.some((edge) => !chosen.has(edge) || edge.from.landing || edge.to.landing)) return;
	for (const edge of edges) if (edge.rank === 'quay' && edge.other < 0) chosen.delete(edge);
}

function reconnect(
	view: FlowView,
	chosen: Map<Street, Band>,
	held: ReadonlySet<Junction>,
	approach: Street
): void {
	const degree = (node: Junction) => node.links.filter((edge) => chosen.has(edge)).length;
	const allowed = (edge: Street) =>
		edge !== approach && edge.rank !== 'bridge' && !held.has(edge.from) && !held.has(edge.to);
	const route = walkingDistances(view.network, (edge) => (allowed(edge) ? edge.length : Infinity));
	const loose = [approach.from, approach.to].filter(
		(node) => !node.landing && !held.has(node) && degree(node) === 1
	);
	loose.forEach((origin) => {
		const { distances, previous } = route(origin);
		const destinations = view.network.nodes.filter(
			(node) => node !== origin && degree(node) && Number.isFinite(distances[node.index])
		);
		if (!destinations.length) return;
		let goal = destinations.reduce((best, node) =>
			distances[node.index] < distances[best.index] ? node : best
		);
		while (previous[goal.index] >= 0) {
			const edge = view.network.edges[previous[goal.index]];
			const band = ribbon(edge, view.original.widths[edge.index], false, true);
			if (band) chosen.set(edge, band);
			goal = across(edge, goal);
		}
	});
}
