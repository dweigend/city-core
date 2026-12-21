/** Fits authored opening families to local industrial bay cells. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { courseRing, type WallCourse, wallVertex } from './industrial-courses.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { edgeWidth } from './industrial-topology.ts';

/** Local dimensions, silhouette, fill and depth of one cutout. */
export interface OpeningPlan {
	readonly center: number;
	readonly halfSpan: number;
	readonly bottom: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	readonly depth: number;
	readonly shape: 'rect' | 'round' | 'arch';
	readonly fill: 'glass' | 'door' | 'louver';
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
		ground &&
		params.zoning === 'plinth-gate' &&
		course.edge === course.tier.edgeRoles.indexOf('street') &&
		bay === Math.floor(course.bays / 2);
	const family = familyFor(course, bay, params);
	if (!entrance && family === 'blind-bunker') return null;
	const [shape, ratio, maxWidth, sill, head] = entrance ? DOOR : RULES[family];
	const center = (bay + 0.5) / course.bays;
	const bottom =
		!entrance && ground && params.zoning === 'plinth-gate' ? Math.max(0.35, sill) : sill;
	const top = Math.max(head, entrance ? Math.min(0.94, 2.3 / course.height) : head);
	const bayWidth =
		Math.min(
			edgeWidth(courseRing(course, bottom), course.edge),
			edgeWidth(courseRing(course, top), course.edge)
		) / course.bays;
	const height = new Vector3(...wallVertex(course, center, top).position).distanceTo(
		new Vector3(...wallVertex(course, center, bottom).position)
	);
	const width = Math.min(maxWidth, ratio * bayWidth);
	if (width < 0.36 || height < 0.4) return null;
	return fitOpening({
		center,
		halfSpan: width / (2 * bayWidth * course.bays),
		bottom,
		top,
		width,
		height,
		shape,
		depth: Math.min(0.18, bayWidth * 0.07),
		fill: entrance ? 'door' : 'glass'
	});
}

/** Whether the course is the building's first authored ground level. */
export function isGround(course: WallCourse): boolean {
	return course.tier.volume.tierIndex === 0 && course.storey === 0;
}

/** Whether the course immediately meets its tier's roof line. */
export function isAttic(course: WallCourse): boolean {
	return course.top === course.tier.volume.topY;
}

function familyFor(course: WallCourse, bay: number, params: IndustrialParams): OpeningFamily {
	if (params.zoning === 'grouped-bays' && course.bays > 2 && bay % 3 === 2) return 'blind-bunker';
	if (params.zoning === 'attic-crown' && isAttic(course)) return 'oculus-band';
	if (params.zoning === 'stair-core' && bay === Math.floor(course.bays / 2))
		return 'vertical-slots';
	return params.openings;
}

function fitOpening(plan: OpeningPlan): OpeningPlan {
	if (plan.shape !== 'round') return plan;
	const diameter = Math.min(plan.width, plan.height);
	const centerY = (plan.bottom + plan.top) / 2;
	const halfHeight = ((plan.top - plan.bottom) * diameter) / (2 * plan.height);
	return {
		...plan,
		halfSpan: (plan.halfSpan * diameter) / plan.width,
		bottom: centerY - halfHeight,
		top: centerY + halfHeight,
		width: diameter,
		height: diameter
	};
}
