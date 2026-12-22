/** Fits opening families to local bays, including gates, bridge doors and zoning exceptions. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { hashSeed } from '../../seeded-random.ts';
import { fitRecess, type WallCourse } from './industrial-courses.ts';
import { ROOMS } from './industrial-mesh.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { edgeWidth, type Range } from './industrial-topology.ts';

type OpeningFamily = IndustrialParams['openings'];
type RuleName = OpeningFamily | 'gate' | 'landing';

/** Share of the bay width, up to `maxWidth` meters, and the storey fractions of both ends. */
export interface OpeningRule
	extends Readonly<Record<'ratio' | 'maxWidth' | 'sill' | 'head', number>> {
	readonly shape: 'rect' | 'round' | 'arch';
}

/** Proportions of all families, of a loading gate and of the door onto a shaft bridge. */
export const OPENING_RULES: Readonly<Record<RuleName, OpeningRule>> = Object.freeze({
	'industrial-grid': { shape: 'rect', ratio: 0.68, maxWidth: 3, sill: 0.24, head: 0.83 },
	'curtain-ribbon': { shape: 'rect', ratio: 0.88, maxWidth: 100, sill: 0.19, head: 0.9 },
	'vertical-slots': { shape: 'rect', ratio: 0.34, maxWidth: 1.15, sill: 0.14, head: 0.9 },
	'oculus-band': { shape: 'round', ratio: 0.72, maxWidth: 2.4, sill: 0.16, head: 0.88 },
	'fanlight-arcade': { shape: 'arch', ratio: 0.68, maxWidth: 2.8, sill: 0.17, head: 0.9 },
	'clerestory-strip': { shape: 'rect', ratio: 0.84, maxWidth: 100, sill: 0.56, head: 0.9 },
	'blind-bunker': { shape: 'rect', ratio: 0, maxWidth: 0, sill: 0.24, head: 0.82 },
	gate: { shape: 'rect', ratio: 0.72, maxWidth: 3.3, sill: 0, head: 0.82 },
	landing: { shape: 'rect', ratio: 0.5, maxWidth: 1.1, sill: 0, head: 0 }
});
/** Lowest sill of windows above a plinth as a storey fraction. */
export const PLINTH_SILL = 0.35;
/** Clear height of a gate and of a bridge door in meters, up to a storey fraction. */
const DOOR_HEIGHT = { gate: 2.3, landing: 2.15, maxHead: 0.94 } as const;

/** Family that replaces the authored one in the exceptional cells of a zoning. */
export const ZONE_FAMILY: Readonly<Partial<Record<IndustrialParams['zoning'], OpeningFamily>>> =
	Object.freeze({
		'grouped-bays': 'blind-bunker',
		'attic-crown': 'oculus-band',
		'stair-core': 'vertical-slots'
	});

/** Edge fraction of the centerline, course fractions of both ends, and metric pane size. */
type OpeningSize = 'center' | 'bottom' | 'top' | 'width' | 'height' | 'depth';

/** Local dimensions, silhouette, fill and depth of one cutout. */
export interface OpeningPlan extends Readonly<Record<OpeningSize, number>> {
	readonly course: WallCourse;
	readonly bay: number;
	/** Course fraction and metric slant from the sill at the course ends and every fold. */
	readonly slant: readonly Range[];
	readonly shape: OpeningRule['shape'];
	readonly fill: 'glass' | 'door' | 'louver';
	/** Room identity in [0, ROOMS), shared by every vertex of the pane (A6). */
	readonly room: number;
}

/** Half-width in meters below which a curved head counts as closed. */
const MIN_HALF_WIDTH = 1e-4;
/** Deepest reveal in meters, and its largest share of the bay. */
const RECESS = { max: 0.18, share: 0.07 } as const;
/** Smallest opening in meters. */
const MIN_SIZE = { width: 0.36, height: 0.4 } as const;

/** Resolves a cutout, or returns undefined when the bay is solid. */
export function planOpening(course: WallCourse, bay: number): OpeningPlan | undefined {
	const { site, edge, storey, bays } = course;
	const { shape, ratio, maxWidth, sill: bottom, head: top, door } = bayRule(course, bay);
	if (!ratio) return;
	const center = (bay + 0.5) / bays;
	const rings = course.sections(bottom, top).map((v) => course.ring(v));
	const [narrow] = rings.sort((a, b) => edgeWidth(a, edge) - edgeWidth(b, edge));
	const cell = edgeWidth(narrow, edge) / bays;
	const depth = Math.min(RECESS.max, cell * RECESS.share);
	const size = fitRecess(narrow, edge, bays, center, [Math.min(maxWidth, ratio * cell), depth]);
	const slant = centerline(course, center, bottom);
	const height = slantAt(slant, top);
	if (size.width < MIN_SIZE.width || height < MIN_SIZE.height) return;
	const key = `${site.tier.volume.key}/${edge}/${storey}/${bay}`;
	const room = hashSeed(0, 'industrial-room', key) % ROOMS;
	const fill = door ? 'door' : 'glass';
	return fitShape({ course, bay, center, bottom, top, ...size, height, slant, shape, fill, room });
}

/** Metric half-width of a pane at metric slant `t` above its sill. */
export function paneHalfWidth({ width, height, shape }: OpeningPlan, t: number): number {
	const radius = width / 2;
	const center = shape === 'round' ? radius : height - radius;
	if (shape === 'rect' || (shape === 'arch' && t <= center)) return radius;
	const half = Math.sqrt(Math.max(0, radius * radius - (t - center) ** 2));
	// A pole closes exactly. Rounding noise there would leave a sliver with a random normal.
	return half < MIN_HALF_WIDTH ? 0 : half;
}

/** Metric slant above the sill at course fraction `v`, linear between folds. */
export function slantAt(slant: readonly Range[], v: number): number {
	return interpolate(slant, v, 0, 1);
}

/** Course fraction at metric slant `t` above the sill, linear between folds. */
export function slantToV(slant: readonly Range[], t: number): number {
	return interpolate(slant, t, 1, 0);
}

/** Sizes a round pane as a true metric circle centered on the bay, and an arch as a semicircle. */
function fitShape(plan: OpeningPlan): OpeningPlan {
	const { shape, width, height, slant } = plan;
	if (shape === 'arch') return { ...plan, width: Math.min(width, height * 1.6) };
	if (shape === 'rect') return plan;
	const size = Math.min(width, height);
	const bottom = slantToV(slant, height / 2 - size / 2);
	const top = slantToV(slant, height / 2 + size / 2);
	const raised = slant.map(([v, t]): Range => [v, t - height / 2 + size / 2]);
	return { ...plan, bottom, top, width: size, height: size, slant: raised };
}

/** Accumulated slant along the pane centerline at the course ends and folds, zeroed at the sill. */
function centerline(course: WallCourse, center: number, sill: number): Range[] {
	const stations = [0, ...course.folds, 1];
	const points = stations.map((v) => new Vector3(...course.vertex(center, v).position));
	let travel = 0;
	const raw = stations.map((v, i): Range => {
		travel += points[i].distanceTo(points[Math.max(0, i - 1)]);
		return [v, travel];
	});
	const zero = slantAt(raw, sill);
	return raw.map(([v, t]) => [v, t - zero]);
}

/** Proportions of one bay. Doors and sills above a plinth adjust to the storey height. */
function bayRule(course: WallCourse, bay: number): OpeningRule & { readonly door: boolean } {
	const { site, edge, storey, ground, height, bays } = course;
	const gate = ground && edge === site.entrance && isCentral(bay, bays);
	const door = site.isLanding(edge, storey, bay) ? 'landing' : gate && 'gate';
	if (door) {
		const clear = Math.min(DOOR_HEIGHT.maxHead, DOOR_HEIGHT[door] / height);
		const rule = OPENING_RULES[door];
		return { ...rule, head: Math.max(rule.head, clear), door: true };
	}
	const { zoning, openings } = site.params;
	const family = (isExceptional(course, bay) && ZONE_FAMILY[zoning]) || openings;
	const authored = OPENING_RULES[family];
	const raised = ground && zoning === 'plinth-gate';
	return { ...authored, sill: Math.max(raised ? PLINTH_SILL : 0, authored.sill), door: false };
}

function isExceptional(course: WallCourse, bay: number): boolean {
	const { bays } = course;
	const { zoning } = course.site.params;
	if (zoning === 'attic-crown') return course.isAttic;
	if (zoning === 'stair-core') return isCentral(bay, bays);
	return zoning === 'grouped-bays' && bays > 2 && Math.min(bay, bays - 1 - bay) % 3 === 2;
}

/** The middle bay, or the middle pair on even counts, so zoning stays mirror-symmetric. */
function isCentral(bay: number, bays: number): boolean {
	return Math.abs(2 * bay + 1 - bays) <= 1;
}

/** Maps one column of the slant table to the other within the segment around `value`. */
function interpolate(slant: readonly Range[], value: number, from: 0 | 1, to: 0 | 1): number {
	let upper = 1;
	while (upper < slant.length - 1 && value > slant[upper][from]) upper++;
	const [a, b] = [slant[upper - 1], slant[upper]];
	return a[to] + ((b[to] - a[to]) * (value - a[from])) / (b[from] - a[from] || 1);
}
