/** Fits authored opening families to local industrial bay cells. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Vec2 } from '../../ports.ts';
import { hashSeed } from '../../seeded-random.ts';
import { courseRing, sectionHeights, type WallCourse, wallVertex } from './industrial-courses.ts';
import {
	entranceEdge,
	familyAt,
	GATE_RULE,
	isCentral,
	LANDING_RULE,
	OPENING_RULES,
	type OpeningRule,
	PLINTH_SILL
} from './industrial-opening-rules.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { fitRecess } from './industrial-recess.ts';
import { INDUSTRIAL_ROOMS } from './industrial-surfaces.ts';
import { edgeWidth } from './industrial-topology.ts';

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
	readonly shape: OpeningRule['shape'];
	readonly fill: 'glass' | 'door' | 'louver';
	/** Room identity in [0, INDUSTRIAL_ROOMS), shared by every vertex of the pane. */
	readonly room: number;
}

/** Half-width in meters below which a curved head counts as closed. */
const MIN_HALF_WIDTH = 1e-4;
/** Deepest reveal in meters. */
const MAX_RECESS = 0.18;
/** Clear height of a gate and of a bridge door in meters, where the storey allows it. */
const GATE_HEIGHT = 2.3;
const LANDING_HEIGHT = 2.15;
/** Highest door head as a storey fraction. */
const MAX_DOOR_HEAD = 0.94;

/** Resolves a cutout, or returns null when the cell is solid. A `landing` cell gets a door. */
export function planOpening(
	course: WallCourse,
	bay: number,
	params: IndustrialParams,
	landing = false
): OpeningPlan | null {
	const door = landing || isEntrance(course, bay, params);
	const { shape, ratio, maxWidth, sill, head } = cellRule(course, bay, params, landing);
	if (!ratio) return null;
	const center = (bay + 0.5) / course.bays;
	const narrow = narrowestRing(course, sill, head);
	const cell = edgeWidth(narrow, course.edge) / course.bays;
	const { width, depth } = fitRecess(narrow, course.edge, course.bays, {
		center,
		width: Math.min(maxWidth, ratio * cell),
		depth: Math.min(MAX_RECESS, cell * 0.07)
	});
	const slant = centerline(course, center, sill);
	const height = slantAt(slant, head);
	if (width < 0.36 || height < 0.4) return null;
	return fitOpening({
		center,
		bottom: sill,
		top: head,
		width,
		height,
		slant,
		shape,
		depth,
		fill: door ? 'door' : 'glass',
		room: roomKey(course, bay)
	});
}

/** Metric half-width of a pane at metric slant `t` above its sill. */
export function paneHalfWidth(plan: OpeningPlan, t: number): number {
	const radius = plan.width / 2;
	if (plan.shape === 'rect') return radius;
	const center = plan.shape === 'round' ? radius : plan.height - radius;
	if (plan.shape === 'arch' && t <= center) return radius;
	const half = Math.sqrt(Math.max(0, radius * radius - (t - center) ** 2));
	// A pole closes exactly. Rounding noise there would leave a sliver with a random normal.
	return half < MIN_HALF_WIDTH ? 0 : half;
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

function isEntrance(course: WallCourse, bay: number, params: IndustrialParams): boolean {
	const { edge, tier, bays } = course;
	return isGround(course) && edge === entranceEdge(tier, params) && isCentral(bay, bays);
}

/** Proportions of one cell, with door heads and plinth sills adjusted to the storey height. */
function cellRule(
	course: WallCourse,
	bay: number,
	params: IndustrialParams,
	landing: boolean
): OpeningRule {
	const { height, storey, bays, tier } = course;
	if (landing) return { ...LANDING_RULE, head: Math.min(MAX_DOOR_HEAD, LANDING_HEIGHT / height) };
	if (isEntrance(course, bay, params)) {
		const head = Math.max(GATE_RULE.head, Math.min(MAX_DOOR_HEAD, GATE_HEIGHT / height));
		return { ...GATE_RULE, head };
	}
	const cell = { bay, bays, storey, storeys: tier.storeys.length - 1 };
	const rule = OPENING_RULES[familyAt(cell, params)];
	const raised = isGround(course) && params.zoning === 'plinth-gate';
	return raised ? { ...rule, sill: Math.max(PLINTH_SILL, rule.sill) } : rule;
}

/** The section between two course fractions with the shortest edge. */
function narrowestRing(course: WallCourse, bottom: number, top: number): readonly Vec2[] {
	const rings = sectionHeights(course, bottom, top).map((v) => courseRing(course, v));
	return rings.reduce((narrow, ring) =>
		edgeWidth(ring, course.edge) < edgeWidth(narrow, course.edge) ? ring : narrow
	);
}

/** Stable shading key of the room behind one bay (A6). */
function roomKey({ tier, edge, storey }: WallCourse, bay: number): number {
	const key = `${tier.volume.key}/${edge}/${storey}/${bay}`;
	return hashSeed(0, 'industrial-room', key) % INDUSTRIAL_ROOMS;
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
