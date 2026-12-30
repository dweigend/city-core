/** Downpipe with a hopper above each cistern, its feed pipe, and the drip lines (A9). */

import { type BufferGeometry, CatmullRomCurve3, TubeGeometry, Vector3 } from 'three/webgpu';
import {
	type DripLine,
	masonryToWorld,
	type WallSurface
} from '../../../../sim/flora/contracts/surfaces.ts';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import type { Vec2, Vec3 } from '../../../../sim/ports.ts';
import type { CisternSite } from './cistern-site.ts';
import { ecoPaints } from './eco-paints.ts';
import { ecoBar, ecoLathe, ecoPart } from './eco-parts.ts';

const { pipeCopper, zinc } = ecoPaints;
const PIPE_RADIUS = 0.055;
/** Distance of the downpipe axis from the masonry in meters. */
const PIPE_GAP = 0.1;
const BRACKET_SPACING = 1.5;
/** Hopper height above the barrel in meters. */
const HOPPER_LIFT = 0.42;
/** Clearance between the pipe and the barrel, a window or the end of the wall in meters. */
const CLEARANCE = { barrel: 0.14, opening: 0.15, end: 0.1 } as const;
const HOPPER: readonly Vec2[] = [
	[0.05, -0.26],
	[0.06, -0.17],
	[0.17, -0.03],
	[0.18, 0.05],
	[0.15, 0.05],
	[0.05, -0.04]
];
const DRIP = { radius: 0.022, gap: 0.04 } as const;

/** Bracketed pipe from the roof edge into a hopper and on to the lid, in world meters. */
export function downpipe(
	{ cistern, slot }: CisternSite,
	{ surfaces }: FloraPlan
): BufferGeometry[] {
	const { wall } = slot;
	const { radius, height, position, building } = cistern;
	const u = pipePosition(wall, slot.u, radius + CLEARANCE.barrel);
	const top = roofHeight(wall, building, surfaces.decks);
	const bottom = position[1] - wall.origin[1] + height + HOPPER_LIFT;
	if (top <= bottom + 0.2) return [];
	const at = (v: number): Vec3 => masonryToWorld(wall, u, v, PIPE_GAP);
	const count = Math.max(2, Math.round((top - bottom) / BRACKET_SPACING));
	const brackets = Array.from({ length: count }, (_, i) => {
		const v = bottom + ((i + 0.5) / count) * (top - bottom);
		return ecoBar(at(v - 0.035), at(v + 0.035), PIPE_RADIUS * 1.45, zinc, 10);
	});
	return [
		ecoBar(at(bottom - 0.03), at(top), PIPE_RADIUS, pipeCopper, 10),
		ecoLathe(HOPPER, at(bottom), pipeCopper, 16),
		feedPipe(at(bottom - 0.24), [position[0], position[1] + height + 0.12, position[2]]),
		...brackets
	];
}

/** Drip pipe along its wall in world meters. */
export function dripPipe({ u0, u1, v }: DripLine, wall: WallSurface): BufferGeometry {
	const from = masonryToWorld(wall, u0, v, DRIP.gap);
	return ecoBar(from, masonryToWorld(wall, u1, v, DRIP.gap), DRIP.radius, pipeCopper, 10);
}

/** Height above the wall foot of the lowest roof of the building that lies on top of the wall. */
function roofHeight(
	wall: WallSurface,
	building: string,
	decks: FloraPlan['surfaces']['decks']
): number {
	const above = decks
		.filter((deck) => deck.building === building)
		.map(({ origin }) => origin[1] - wall.origin[1])
		.filter((height) => height >= wall.height - 1);
	return above.length > 0 ? Math.min(...above) : wall.height;
}

/** Position beside the barrel that is on the wall and clear of windows. */
function pipePosition({ width, openings }: WallSurface, u: number, beside: number): number {
	const isFree = (at: number) =>
		at > CLEARANCE.end &&
		at < width - CLEARANCE.end &&
		openings.every(({ u0, u1 }) => at < u0 - CLEARANCE.opening || at > u1 + CLEARANCE.opening);
	return [u - beside, u + beside].find(isFree) ?? u;
}

/** Bends over the rim of the barrel and drops onto the lid. */
function feedPipe(from: Vec3, to: Vec3): BufferGeometry {
	const [start, lid] = [new Vector3(...from), new Vector3(...to)];
	const run = lid.y + 0.1;
	const points = [
		start,
		start.clone().setY(run + 0.02),
		start.clone().lerp(lid, 0.18).setY(run),
		start.clone().lerp(lid, 0.85).setY(run),
		lid.clone().setY(run - 0.03),
		lid
	];
	const path = new CatmullRomCurve3(points, false, 'centripetal');
	return ecoPart(new TubeGeometry(path, 28, PIPE_RADIUS, 10), pipeCopper);
}
