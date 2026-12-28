/** Insets aperture rings corner by corner, for chamfers, funnels, hoods and ribs of even width. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { signedArea } from '../../facade/convex-cell.ts';
import { isSimpleRing } from './ring-clearance.ts';

/** Shortest edge, in meters, that an inset may leave. */
const MIN_EDGE = 0.01;
/** Smallest sum of one and the cosine between two edge normals; sharper corners have no inset. */
const MIN_TURN = 0.1;
/** Least distance in meters from the center to every edge of a ring that shrinks toward it. */
const MIN_CLEARANCE = 0.04;
/** Largest shares of the way to its center that a corner moves for a chamfer and for a full splay. */
const MAX_BEVEL = 0.13;
const MAX_SPLAY = 0.5;
/** Shares of a splay tried in turn before the reveal of a winding ring stays straight. */
const SPLAY_TRIALS = [1, 0.5, 0.25, 0.1];
/** Inset of a hood's crest as a splay over its height, and the share of that height at its sill. */
const HOOD_SPLAY = 0.6;
const HOOD_SILL = 0.3;

/** Outer edge of a convex hood, which rises from its sill to a brow over the opening. */
export interface HoodCrest {
	/** Crest ring with one corner per rim corner. */
	readonly ring: Vector2[];
	/** Height of every corner in front of the panel, and of the brow, in meters. */
	readonly rises: readonly number[];
	readonly height: number;
}

/**
 * Seat behind the chamfer of an aperture, with one corner per rim corner. Star-shaped rims shrink
 * toward their center and other ones, if `mitred`, by an even inset. A rim without room for either
 * is returned unchanged.
 */
export function bevelSeat(ring: Vector2[], limit: number, mitred: boolean): Vector2[] {
	return shrunkRing(ring, limit, MAX_BEVEL) ?? ((mitred && mitreInset(ring, limit)) || ring);
}

/**
 * Glass ring at the narrow end of a funnel-shaped reveal, with one corner per rim corner. A corner
 * moves inward by at most `splay` times the depth. A ring without room for a funnel is returned
 * unchanged, which leaves its reveal straight.
 *
 * @param depth - Reveal depth in meters.
 * @param splay - Share of the steepest regular funnel, [0, 1.5].
 */
export function splaySeat(ring: Vector2[], depth: number, splay: number): Vector2[] {
	if (splay === 0) return ring;
	const reach = splay * depth;
	const shrunk = shrunkRing(ring, reach, splay * MAX_SPLAY);
	if (shrunk) return shrunk;
	const least = (1 - MAX_SPLAY * Math.max(1, splay)) ** 2 * signedArea(ring);
	const funnels = SPLAY_TRIALS.map((share) => mitreInset(ring, share * reach));
	// A mitred corner moves farther than its edges, the more so the sharper it is.
	const fits = (inner: Vector2[]) =>
		signedArea(inner) >= least && inner.every((point, i) => point.distanceTo(ring[i]) <= reach);
	return funnels.find((inner) => inner && fits(inner)) ?? ring;
}

/** Plans the crest of a hood of `height` meters; a ring without room for facets gets a plumb collar. */
export function hoodCrest(rim: Vector2[], height: number): HoodCrest {
	const ring = splaySeat(rim, height, HOOD_SPLAY);
	const levels = ring.map(({ y }) => y);
	const low = Math.min(...levels);
	const span = Math.max(...levels) - low;
	const rises = levels.map((y) => height * (HOOD_SILL + ((1 - HOOD_SILL) * (y - low)) / span));
	return { ring, rises, height };
}

/**
 * Moves every edge of a simple counterclockwise ring inward and keeps all of its corners. Returns
 * undefined where an edge would vanish or the ring would cross itself.
 */
export function mitreInset(ring: readonly Vector2[], distance: number): Vector2[] | undefined {
	const edges = ring.map((point, i) => ring[(i + 1) % ring.length].clone().sub(point).normalize());
	const turns = edges.map((edge, i) => 1 + edge.dot(edges[(i || ring.length) - 1]));
	if (Math.min(...turns) < MIN_TURN) return undefined;
	const inner = ring.map((point, i) => {
		const bisector = edges[(i || ring.length) - 1].clone().add(edges[i]);
		const shift = new Vector2(-bisector.y, bisector.x).multiplyScalar(distance / turns[i]);
		return shift.add(point);
	});
	const valid = inner.every((point, i) => {
		const next = inner[(i + 1) % inner.length];
		return next.clone().sub(point).dot(edges[i]) >= MIN_EDGE;
	});
	return valid && isSimpleRing(inner) ? inner : undefined;
}

/**
 * Moves the corners of a star-shaped ring toward its center by at most `limit` meters and `share` of
 * the way. Returns undefined where the center lies too close to an edge or behind it.
 */
function shrunkRing(ring: readonly Vector2[], limit: number, share: number): Vector2[] | undefined {
	const center = ring
		.reduce((sum, point) => sum.add(point), new Vector2())
		.divideScalar(ring.length);
	const clearance = ring.reduce((minimum, start, i) => {
		const edge = ring[(i + 1) % ring.length].clone().sub(start);
		return Math.min(minimum, edge.cross(center.clone().sub(start)) / edge.length());
	}, Infinity);
	if (clearance < MIN_CLEARANCE) return undefined;
	const radius = Math.max(...ring.map((point) => point.distanceTo(center)));
	const fraction = Math.min(share, limit / radius);
	return ring.map((point) => point.clone().lerp(center, fraction));
}
