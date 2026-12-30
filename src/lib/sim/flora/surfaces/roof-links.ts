/** Finds the walls that receive the water of a roof and stand below its eaves. */

import type { DeckSurface, SurfaceLink, WallSurface } from '../contracts/surfaces.ts';

/** Largest height difference in meters between a wall top and the roof that drains onto it. */
const ROOF_TOLERANCE = 0.7;
/** Largest distance in meters between a roof edge and the wall plane below it. */
const EDGE_TOLERANCE = 0.75;
/** Shortest shared edge in meters that carries water. */
const MIN_OVERLAP = 0.5;
/** Dry end of a spill at each building corner in meters. */
const CORNER_GAP = 0.25;
const EAVES_PROJECTION = 0.36;

type Span = readonly [start: number, end: number];

/** Links every wall to the roof of the same building that ends above it. */
export function roofLinks(
	decks: readonly DeckSurface[],
	walls: readonly WallSurface[]
): SurfaceLink[] {
	return walls.flatMap((wall): SurfaceLink[] => {
		for (const deck of decks) {
			const [start, end] = isRoofOf(deck, wall) ? sharedEdge(deck, wall) : [0, 0];
			if (end - start < MIN_OVERLAP) continue;
			const link = { fromKey: deck.key, toKey: wall.key, projection: EAVES_PROJECTION };
			const [u0, u1] = [start + CORNER_GAP, Math.max(start + 2 * CORNER_GAP, end - CORNER_GAP)];
			return [
				{ ...link, kind: 'spill', u0, u1 },
				{ ...link, kind: 'overhang', u0: start, u1: end }
			];
		}
		return [];
	});
}

function isRoofOf(deck: DeckSurface, wall: WallSurface): boolean {
	const top = wall.origin[1] + wall.height;
	return deck.building === wall.building && Math.abs(deck.origin[1] - top) <= ROOF_TOLERANCE;
}

/** Wall interval in meters below the roof edge, empty when the roof ends elsewhere. */
function sharedEdge(deck: DeckSurface, wall: WallSurface): Span {
	const corners = [
		[0, 0],
		[deck.width, 0],
		[0, deck.depth],
		[deck.width, deck.depth]
	].map(([u, v]) => cornerOnWall(deck, wall, u, v));
	if (Math.min(...corners.map(({ away }) => Math.abs(away))) > EDGE_TOLERANCE) return [0, 0];
	const along = corners.map((corner) => corner.along);
	return [Math.max(0, Math.min(...along)), Math.min(wall.width, Math.max(...along))];
}

function cornerOnWall(deck: DeckSurface, wall: WallSurface, u: number, v: number) {
	const offset = [0, 1, 2].map(
		(axis) => deck.origin[axis] + deck.u[axis] * u + deck.v[axis] * v - wall.origin[axis]
	);
	const dot = (axis: readonly number[]) =>
		offset[0] * axis[0] + offset[1] * axis[1] + offset[2] * axis[2];
	return { along: dot(wall.u), away: dot(wall.w) };
}
