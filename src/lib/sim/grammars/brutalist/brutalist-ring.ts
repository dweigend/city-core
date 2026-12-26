/** Derives the metric wall charts of a closed vertical ring and the exact mitres between them. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Scope } from '../../envelope/envelope-scope.ts';
import type { WallFrame } from './brutalist-frame.ts';
import type { BrutalistTier } from './brutalist-tier.ts';

/** Exterior turn between two walls: a positive sine bounds an outside corner. */
export interface Turn {
	readonly sin: number;
	readonly cos: number;
}

/** Meeting point of two inset courses, measured from the shared corner in one wall's chart. */
export interface Mitre {
	/** Distance in meters by which the course ends before the corner. */
	readonly back: number;
	readonly depth: number;
}

/** Turn of a chart that continues straight on. */
export const STRAIGHT: Turn = Object.freeze({ sin: 0, cos: 1 });

const EPSILON = 1e-8;
/** Longest mitre as a multiple of the course inset; sharper corners are blunted on both walls. */
const MITRE_LIMIT = 4;
/** Concrete left between the voids of two walls at their shared corner, in meters. */
const CORNER_WEB = 0.12;
/** Reveals keep clear of the neighboring wall within this pier of an acute corner. */
const ACUTE = { cos: -0.17, pier: 1.8, share: 0.22, factor: 2.5 } as const;

/** Reads the closed vertical wall ring of one unprofiled tier or throws RangeError. */
export function wallFrames({ key, volume, walls }: BrutalistTier): WallFrame[] {
	if (walls.length !== volume.ring.length || walls.length < 3) {
		throw new RangeError(`Brutalist tier '${key}' requires a closed ring of at least three walls`);
	}
	if (walls.some(({ w }) => Math.abs(w[1]) > EPSILON)) {
		throw new RangeError(`Brutalist tier '${key}' requires vertical walls`);
	}
	return walls.map((wall, i) => {
		const previous = walls[(i + walls.length - 1) % walls.length];
		return frame(wall, previous, walls[(i + 1) % walls.length], walls);
	});
}

/**
 * Intersects two courses inset by `own` and `other` meters. A party wall passes zero, which pins the
 * corner to its plane. Both charts of a corner blunt by the same factor and so agree on the point.
 */
export function mitre({ sin, cos }: Turn, own: number, other: number): Mitre {
	if (own === other && own === 0) return { back: 0, depth: 0 };
	const half = sin / (1 + cos);
	if (own === other) {
		const scale = Math.min(1, MITRE_LIMIT / Math.abs(half));
		return { back: own * half * scale, depth: own * scale };
	}
	if (Math.abs(sin) < EPSILON) return { back: 0, depth: 0 };
	const back = own * half + (other - own) / sin;
	const across = other * half + (own - other) / sin;
	const reach = Math.max(Math.abs(back), Math.abs(across));
	const scale = Math.min(1, (MITRE_LIMIT * Math.max(own, other)) / reach);
	return { back: back * scale, depth: own * scale };
}

/** Clearance in meters that limits a course around the whole ring, including its corner mitres. */
export function ringClearance(frames: readonly WallFrame[]): number {
	return frames.reduce((least, wall, i) => {
		const before = frames[(i + frames.length - 1) % frames.length];
		const after = frames[(i + 1) % frames.length];
		const spent = shortening(wall.start, before, wall) + shortening(wall.end, wall, after);
		return Math.min(least, wall.clearance, (2 * wall.width) / Math.max(spent, EPSILON));
	}, Infinity);
}

/**
 * Meters along the wall that a void gives up at this corner per meter of its depth. Voids beyond it
 * stay on their own side of the bisector, or behind the plane of an adjoining party wall.
 */
export function cornerSlope({ sin, cos }: Turn, besideParty: boolean): number {
	if (sin <= EPSILON) return 0;
	return besideParty ? Math.max(0, -cos / sin) : sin / (1 + cos);
}

/**
 * First and last station of a wall between which voids of `depth` meters neither meet the voids of
 * the next wall inside the building nor cross a party plane.
 */
export function voidSpan(
	frames: readonly WallFrame[],
	index: number,
	depth: number
): readonly [left: number, right: number] {
	const frame = frames[index];
	const before = frames[(index + frames.length - 1) % frames.length];
	const after = frames[(index + 1) % frames.length];
	return [
		depth * cornerSlope(frame.start, before.party) + CORNER_WEB,
		frame.width - depth * cornerSlope(frame.end, after.party) - CORNER_WEB
	];
}

/** Exterior turn from one wall into the next. */
function turn(from: Scope, to: Scope): Turn {
	return { sin: dot(from.u, to.w), cos: dot(from.u, to.u) };
}

function shortening({ sin, cos }: Turn, from: WallFrame, to: WallFrame): number {
	const slope = from.party === to.party ? sin / (1 + cos) : 1 / sin;
	return Math.min(MITRE_LIMIT, Math.abs(slope));
}

function frame(wall: Scope, previous: Scope, next: Scope, walls: readonly Scope[]): WallFrame {
	const width = wall.size[0];
	const start = turn(previous, wall);
	const end = turn(wall, next);
	const reach = opposingDepth(wall, walls);
	return {
		key: wall.context.wallKey,
		origin: new Vector3(...wall.origin),
		along: new Vector3(...wall.u),
		normal: new Vector3(...wall.w),
		width,
		reach,
		clearance: Math.min(reach, cornerClearance(start, width), cornerClearance(end, width)),
		party: wall.context.edgeRole === 'party',
		start,
		end
	};
}

/** Nearest inward depth of a wall that turned at least about 80 degrees away from this one. */
function opposingDepth(wall: Scope, walls: readonly Scope[]): number {
	return walls.reduce((nearest, other, i) => {
		if (dot(wall.w, other.w) > 0.2) return nearest;
		const ends = [other.origin, walls[(i + 1) % walls.length].origin];
		const depths = ends
			.map(([x, , z]) => (wall.origin[0] - x) * wall.w[0] + (wall.origin[2] - z) * wall.w[2])
			.filter((depth) => depth > EPSILON);
		return Math.min(nearest, ...depths);
	}, Infinity);
}

function cornerClearance({ sin, cos }: Turn, width: number): number {
	if (sin <= 0 || cos > ACUTE.cos) return Infinity;
	const pier = Math.min(ACUTE.pier, width * ACUTE.share);
	return (ACUTE.factor * pier * (1 + cos)) / sin;
}

function dot(a: readonly number[], b: readonly number[]): number {
	return a[0] * b[0] + a[2] * b[2];
}
