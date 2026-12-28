/** Places disjoint oblique voids at the corners and on the walls of a solid body. */

import { Plane } from 'three/src/math/Plane.js';
import type { Vector3 } from 'three/src/math/Vector3.js';
import { rng } from '../../../seeded-random.ts';
import { type FoldBounds, type WallFrame, wallPoint } from '../core/brutalist-frame.ts';
import { UP } from '../core/brutalist-patch.ts';
import type { TierDesign } from '../core/brutalist-tier.ts';
import { type ConvexSolid, convexSolid } from '../core/convex-solid.ts';

/** Share of a wall and of the free depth behind it that one void may take, below one half. */
const WALL_SHARE = 0.42;
/** Depth of a void in a single wall as a share of the free depth, and its largest width. */
const NICHE = { depth: 0.3, width: 0.6 } as const;
/** Smallest side and height of a void in meters. */
const MIN_SIDE = 1.6;
const MIN_HEIGHT = 2.4;
/** Corners with a sharper or flatter turn stay whole. */
const MAX_TURN_COS = 0.75;
/** Solid course above the base storey and below the crown in meters. */
const COURSE = 0.6;
/** Rise of a floor or fall of a ceiling per meter of depth: base value and seeded range. */
const TILT = [0.18, 0.4] as const;

/** Convex void with the indices of the walls it opens. */
export interface CarvedVoid {
	readonly solid: ConvexSolid;
	readonly walls: readonly number[];
}

/** Largest sides of a void in one place of the plan. */
interface Zone {
	readonly walls: readonly number[];
	/** Room along the first wall, and along the second one or into the building. */
	readonly room: readonly [number, number];
}

/** Triangle of a void in plan: counterclockwise from above, with its outward direction. */
export interface VoidPlan {
	readonly corners: readonly [Vector3, Vector3, Vector3];
	/** Point of the triangle that lies furthest out. */
	readonly tip: Vector3;
	readonly outward: Vector3;
}

/**
 * Cuts up to `cut` voids. Each one draws a zone of its own, whose room ends before the middle of the
 * building, so voids never meet. The first void opens the roof unless another tier stands on it.
 */
export function carvedVoids(
	frames: readonly WallFrame[],
	bounds: FoldBounds,
	design: TierDesign,
	seed: number
): CarvedVoid[] {
	const zones = voidZones(frames);
	const voids: CarvedVoid[] = [];
	for (let i = 0; i < design.cut && zones.length > 0; i++) {
		const random = rng(seed, `cut/${i}`);
		const [zone] = zones.splice(Math.floor(random() * zones.length), 1);
		const plan = voidPlan(frames, zone, design, random);
		const planes = [...sidePlanes(plan), ...levelPlanes(plan, bounds, design, i === 0, random)];
		const solid = planes.length > 3 && convexSolid(planes, plan.tip, bounds.height * 4);
		if (solid) voids.push({ solid, walls: zone.walls });
	}
	return voids;
}

/** Corners between two free walls, then the free walls that touch none of them. */
function voidZones(frames: readonly WallFrame[]): Zone[] {
	const corners = frames.flatMap((frame, i): Zone[] => {
		const j = (i + 1) % frames.length;
		const next = frames[j];
		const { sin, cos } = frame.end;
		if (frame.party || next.party || sin <= 0 || Math.abs(cos) > MAX_TURN_COS) return [];
		const room = [
			WALL_SHARE * Math.min(frame.width, next.reach / sin),
			WALL_SHARE * Math.min(next.width, frame.reach / sin)
		] as const;
		return Math.min(...room) < MIN_SIDE ? [] : [{ walls: [i, j], room }];
	});
	const taken = new Set(corners.flatMap(({ walls }) => walls));
	const niches = frames.flatMap((frame, i): Zone[] => {
		const deep = NICHE.depth * Math.min(frame.reach, frame.clearance);
		const room = [NICHE.width * frame.width, deep] as const;
		if (frame.party || taken.has(i) || Math.min(...room) < MIN_SIDE) return [];
		return [{ walls: [i], room }];
	});
	return [...corners, ...niches];
}

function voidPlan(
	frames: readonly WallFrame[],
	{ walls, room }: Zone,
	{ bay, depth }: TierDesign,
	random: () => number
): VoidPlan {
	const long = bay * (1 + 0.4 * random());
	const short = depth * (2.2 + 0.8 * random());
	const [frame, next] = walls.map((index) => frames[index]);
	const sides = !next || random() < 0.5 ? [long, short] : [short, long];
	const [first, second] = sides.map((side, i) => Math.min(room[i], Math.max(MIN_SIDE, side)));
	const at = (u: number, inward = 0) => wallPoint(frame, u, 0, inward).point;
	if (next) {
		const tip = at(frame.width);
		const corners = [at(frame.width - first), tip, wallPoint(next, second, 0).point] as const;
		return { corners, tip, outward: frame.normal.clone().add(next.normal).normalize() };
	}
	const left = (frame.width - first) * (0.35 + 0.3 * random());
	const tip = at(left);
	const apex = at(left + first * (random() < 0.5 ? 0.2 : 0.8), second);
	return { corners: [tip, at(left + first), apex], tip, outward: frame.normal };
}

function sidePlanes({ corners }: VoidPlan): Plane[] {
	return corners.map((from, i) => {
		const edge = corners[(i + 1) % 3].clone().sub(from).normalize();
		return new Plane().setFromNormalAndCoplanarPoint(edge.cross(UP), from);
	});
}

/** Floor and ceiling that close toward the back, or the roof plane; none where too little fits. */
export function levelPlanes(
	{ corners, tip, outward }: VoidPlan,
	{ base, head, height, floor }: FoldBounds,
	{ order, covered }: TierDesign,
	first: boolean,
	random: () => number
): Plane[] {
	const open = first && !covered;
	const top = open ? height : head - COURSE / 2;
	const room = top - base - COURSE;
	const tall = Math.min(room, order * floor + (open ? height - head : 0));
	if (tall < MIN_HEIGHT) return [];
	const low = open ? top - tall : base + COURSE + (room - tall) * random();
	const deep = Math.max(...corners.map((corner) => tip.clone().sub(corner).dot(outward)));
	const tilt = () => Math.min(TILT[0] + TILT[1] * random(), (tall * 0.35) / deep);
	const level = (y: number, slope: number, up: number) => {
		const normal = outward.clone().multiplyScalar(-slope).addScaledVector(UP, up).normalize();
		return new Plane().setFromNormalAndCoplanarPoint(normal, tip.clone().addScaledVector(UP, y));
	};
	return [level(low, tilt(), -1), open ? level(top, 0, 1) : level(low + tall, tilt(), 1)];
}
