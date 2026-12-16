/** Places ribbon junctions in the original street reservations, smoothing short quay segments. */

import { MathUtils, Vector2 } from 'three/webgpu';
import { dot } from '../sim/grid/planar-geometry.ts';
import { normal } from '../sim/paths/planar-axis.ts';
import { across, type Junction, type Street } from '../sim/paths/street-graph.ts';
import type { FlowView } from './flow-view.ts';
import { type Band, civic } from './ribbon-selection.ts';

/** A trimmed ribbon end. Its direction points out of the junction. */
export interface Mouth {
	readonly point: Vector2;
	readonly axis: Vector2;
	half: number;
}

/** Center, trimmed ends and paint of one junction in world XZ. */
export interface Hub {
	readonly point: Vector2;
	readonly half: number;
	readonly code: number;
	readonly square: boolean;
	readonly arms: Mouth[];
}

const smoothing = { passes: 5, reach: 5, weight: 0.25 };
const trim = { minimum: 5, maximum: 10, radii: 4.5, share: 0.46 };

/** Builds smooth promenade runs between fixed bridgeheads and branch points. */
export function ribbonHubs(view: FlowView, chosen: ReadonlyMap<Street, Band>): Hub[] {
	const hubs = view.network.nodes.map((node) => centerHub(view, chosen, node));
	const chain = view.network.nodes.filter(
		(node) =>
			!node.landing && node.links.length === 2 && node.links.every((edge) => edge.rank === 'quay')
	);
	for (let pass = 0; pass < smoothing.passes; pass++) {
		const centers = chain.map((node) => smoothed(node, hubs));
		chain.forEach((node, i) => {
			hubs[node.index].point.copy(centers[i]);
		});
	}
	return hubs;
}

/** Trims the strip before the center, leaving space for a rounded corner or a branch. */
export function attachMouth(hub: Hub, target: Pick<Mouth, 'point' | 'half'>): Mouth {
	const axis = target.point.clone().sub(hub.point);
	const length = axis.length();
	const reach = MathUtils.clamp(hub.half * trim.radii, trim.minimum, trim.maximum);
	const gap = Math.min(reach, trim.share * length);
	const point = hub.point.clone().addScaledVector(axis.normalize(), gap);
	const half = MathUtils.lerp(hub.half, target.half, gap / (length || 1));
	const arm = { point, axis, half };
	hub.arms.push(arm);
	return arm;
}

function centerHub(view: FlowView, chosen: ReadonlyMap<Street, Band>, node: Junction): Hub {
	const streets = node.links.filter((edge) => chosen.has(edge));
	const bands = streets.flatMap((edge) => chosen.get(edge) ?? []);
	const widest = Math.max(0, ...bands.map((band) => band.half));
	const mean = bands.reduce((sum, band) => sum + band.half, 0) / (bands.length || 1);
	const square = node.links.some((edge) => civic(view, edge));
	const half = (mean + widest) * 0.5 * (square ? 1.24 : 1);
	const code = Math.max(0, ...bands.map((band) => band.code));
	const point = new Vector2(...node.point);
	const banks = streets.filter((edge) => edge.other < 0);
	if (banks.length) insetBank(view, point, banks);
	const arms: Mouth[] = [];
	if (streets.length !== 1 || square) return { point, half, code, square, arms };
	const [street] = streets;
	if (banks.length && !node.links.some((link) => boundaryExit(link, street))) {
		const rim = new Vector2(...node.point);
		const axis = rim.clone().sub(point).normalize();
		arms.push({ point: rim.addScaledVector(axis, half), half, axis });
	}
	if (!banks.length && !node.landing) {
		const inland = new Vector2(...across(street, node).point);
		point.lerp(inland, Math.min(0.35, (3 * half) / street.length));
	}
	return { point, half, code, square, arms };
}

function boundaryExit(edge: Street, arm: Street): boolean {
	if (edge.other >= 0) return false;
	if (arm.other >= 0 || arm.rank === 'quay') return true;
	return dot(normal(edge.from.point, edge.to.point), normal(arm.from.point, arm.to.point)) < 0.98;
}

function insetBank(view: FlowView, point: Vector2, banks: Street[]): void {
	const shift = new Vector2();
	const [first, second] = banks.map((edge) => {
		const axis = normal(edge.from.point, edge.to.point);
		shift.addScaledVector(new Vector2(...axis), view.original.widths[edge.index].left / 2);
		return axis;
	});
	const scale = second ? Math.max(0.7, 1 + dot(first, second)) : 1;
	point.addScaledVector(shift, 1 / scale);
}

function smoothed(node: Junction, hubs: Hub[]): Vector2 {
	const point = hubs[node.index].point;
	const result = point.clone();
	for (const edge of node.links) {
		const other = hubs[across(edge, node).index].point;
		const pull = other.clone().sub(point).clampLength(0, smoothing.reach);
		result.addScaledVector(pull, smoothing.weight);
	}
	return result;
}
