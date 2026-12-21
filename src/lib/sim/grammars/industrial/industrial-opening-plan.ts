/** Fits authored opening families to local industrial bay cells. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { hashSeed } from '../../seeded-random.ts';
import { courseRing, sectionHeights, type WallCourse, wallVertex } from './industrial-courses.ts';
import type { EdgeSpan } from './industrial-occupancy.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { INDUSTRIAL_ROOMS } from './industrial-surfaces.ts';
import { bayCount, edgeWidth, type TierLattice } from './industrial-topology.ts';

/** Local dimensions, silhouette, fill and depth of one cutout. */
export interface OpeningPlan {
	/** Edge fraction of the pane centerline. */
	readonly center: number;
	/** Course fractions of the sill and head. */
	readonly bottom: number;
	readonly top: number;
	/** Metric pane width, constant over the height, and slant height along the centerline. */
	readonly width: number;
	readonly height: number;
	/** Course fraction and metric slant from the sill at the course ends and every fold. */
	readonly slant: readonly (readonly [v: number, t: number])[];
	readonly depth: number;
	readonly shape: 'rect' | 'round' | 'arch';
	readonly fill: 'glass' | 'door' | 'louver';
	/** Room identity in [0, INDUSTRIAL_ROOMS), shared by every vertex of the pane. */
	readonly room: number;
}

type OpeningFamily = IndustrialParams['openings'];
type Rule = readonly [
	OpeningPlan['shape'],
	ratio: number,
	maxWidth: number,
	sill: number,
	head: number
];

const RULES: Record<OpeningFamily, Rule> = {
	'industrial-grid': ['rect', 0.68, 3, 0.24, 0.83],
	'curtain-ribbon': ['rect', 0.88, Infinity, 0.19, 0.9],
	'vertical-slots': ['rect', 0.34, 1.15, 0.14, 0.9],
	'oculus-band': ['round', 0.72, 2.4, 0.16, 0.88],
	'fanlight-arcade': ['arch', 0.68, 2.8, 0.17, 0.9],
	'clerestory-strip': ['rect', 0.84, Infinity, 0.56, 0.9],
	'blind-bunker': ['rect', 0, 0, 0.24, 0.82]
};
const DOOR: Rule = ['rect', 0.72, 3.3, 0, 0.82];

/** Resolves a cutout, or returns null when the cell is solid. */
export function planOpening(
	course: WallCourse,
	bay: number,
	params: IndustrialParams
): OpeningPlan | null {
	const ground = isGround(course);
	const entrance =
		ground && course.edge === entranceEdge(course.tier, params) && isCentral(bay, course.bays);
	const family = familyFor(course, bay, params);
	if (!entrance && family === 'blind-bunker') return null;
	const [shape, ratio, maxWidth, sill, head] = entrance ? DOOR : RULES[family];
	const center = (bay + 0.5) / course.bays;
	const bottom =
		!entrance && ground && params.zoning === 'plinth-gate' ? Math.max(0.35, sill) : sill;
	const top = Math.max(head, entrance ? Math.min(0.94, 2.3 / course.height) : head);
	const narrowest = Math.min(
		...sectionHeights(course, bottom, top).map((v) => edgeWidth(courseRing(course, v), course.edge))
	);
	const slant = centerline(course, center, bottom);
	const height = slantAt(slant, top);
	const width = Math.min(maxWidth, (ratio * narrowest) / course.bays);
	if (width < 0.36 || height < 0.4) return null;
	return fitOpening({
		center,
		bottom,
		top,
		width,
		height,
		slant,
		shape,
		depth: Math.min(0.18, (narrowest / course.bays) * 0.07),
		fill: entrance ? 'door' : 'glass',
		room: roomKey(course, bay)
	});
}

/** Central bay fractions of the gate on one edge, or undefined on edges without a gate. */
export function entranceSpan(
	tier: TierLattice,
	edge: number,
	params: IndustrialParams
): EdgeSpan | undefined {
	if (edge !== entranceEdge(tier, params)) return;
	const bays = bayCount(edgeWidth(tier.reference, edge), params.bayWidth);
	const half = bays % 2 ? 0.5 / bays : 1 / bays;
	return [0.5 - half, 0.5 + half];
}

/** Metric half-width of a pane at metric slant `t` above its sill. */
export function paneHalfWidth(plan: OpeningPlan, t: number): number {
	const radius = plan.width / 2;
	if (plan.shape === 'rect') return radius;
	const center = plan.shape === 'round' ? radius : plan.height - radius;
	if (plan.shape === 'arch' && t <= center) return radius;
	return Math.sqrt(Math.max(0, radius * radius - (t - center) ** 2));
}

/** Metric slant above the sill at course fraction `v`, linear between folds. */
export function slantAt(slant: OpeningPlan['slant'], v: number): number {
	return interpolate(slant, v, 0, 1);
}

/** Course fraction at metric slant `t` above the sill, linear between folds. */
export function slantToV(slant: OpeningPlan['slant'], t: number): number {
	return interpolate(slant, t, 1, 0);
}

/** Whether the course is the building's first authored ground level. */
export function isGround(course: WallCourse): boolean {
	return course.tier.volume.tierIndex === 0 && course.storey === 0;
}

/** Whether the course immediately meets its tier's roof line. */
export function isAttic(course: WallCourse): boolean {
	return course.top === course.tier.volume.topY;
}

/** The lowest tier's first street edge under plinth-gate zoning, or -1. */
function entranceEdge({ volume, edgeRoles }: TierLattice, { zoning }: IndustrialParams): number {
	return zoning === 'plinth-gate' && volume.tierIndex === 0 ? edgeRoles.indexOf('street') : -1;
}

/** Stable shading key of the room behind one bay (A6). */
function roomKey({ tier, edge, storey }: WallCourse, bay: number): number {
	const key = `${tier.volume.key}/${edge}/${storey}/${bay}`;
	return hashSeed(0, 'industrial-room', key) % INDUSTRIAL_ROOMS;
}

function familyFor(course: WallCourse, bay: number, params: IndustrialParams): OpeningFamily {
	const mirrored = Math.min(bay, course.bays - 1 - bay);
	if (params.zoning === 'grouped-bays' && course.bays > 2 && mirrored % 3 === 2) {
		return 'blind-bunker';
	}
	if (params.zoning === 'attic-crown' && isAttic(course)) return 'oculus-band';
	if (params.zoning === 'stair-core' && isCentral(bay, course.bays)) return 'vertical-slots';
	return params.openings;
}

/** The middle bay, or the middle pair on even counts, so zoning stays mirror-symmetric. */
function isCentral(bay: number, bays: number): boolean {
	return Math.abs(2 * bay + 1 - bays) <= 1;
}

/** Sizes a round pane as a true metric circle centered on the cell, and an arch as a semicircle. */
function fitOpening(plan: OpeningPlan): OpeningPlan {
	if (plan.shape === 'arch') return { ...plan, width: Math.min(plan.width, plan.height * 1.6) };
	if (plan.shape !== 'round') return plan;
	const diameter = Math.min(plan.width, plan.height);
	const middle = plan.height / 2;
	const bottom = slantToV(plan.slant, middle - diameter / 2);
	const slant = plan.slant.map(([v, t]) => [v, t - middle + diameter / 2] as const);
	return {
		...plan,
		bottom,
		top: slantToV(plan.slant, middle + diameter / 2),
		width: diameter,
		height: diameter,
		slant
	};
}

/** Accumulated slant along the pane centerline at the course ends and folds, zeroed at the sill. */
function centerline(course: WallCourse, center: number, sill: number): OpeningPlan['slant'] {
	const stations = [0, ...course.folds, 1];
	const point = (v: number) => new Vector3(...wallVertex(course, center, v).position);
	let travel = 0;
	const raw = stations.map((v, i) => {
		if (i > 0) travel += point(v).distanceTo(point(stations[i - 1]));
		return [v, travel] as const;
	});
	const zero = interpolate(raw, sill, 0, 1);
	return raw.map(([v, t]) => [v, t - zero] as const);
}

function interpolate(pairs: OpeningPlan['slant'], value: number, from: 0 | 1, to: 0 | 1): number {
	for (let i = 1; i < pairs.length; i++) {
		const [a, b] = [pairs[i - 1], pairs[i]];
		if (value > b[from] && i < pairs.length - 1) continue;
		const span = b[from] - a[from];
		return a[to] + ((b[to] - a[to]) * (value - a[from])) / (span || 1);
	}
	return pairs[0][to];
}
