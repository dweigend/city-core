/** Mitre and party-plane geometry of Eco relief in the frame of one wall. */

import type { CutPlane, FacadeWall as EcoWall } from '../../facade/facade-wall.ts';

/** The same wall with a mitre over its full width, for roofs deeper than `MITRE_ZONE`. */
export function fanned(wall: EcoWall): EcoWall {
	return { ...wall, mitreZone: wall.width };
}

/** Shift along x in meters that leads relief at depth `z` to the corner bisector. */
export function mitreShift(
	{ joints, cuts, width, mitreZone }: EcoWall,
	x: number,
	z: number
): number {
	// Relief in front of a free end stays square to the wall until a party plane cuts it.
	const start = joints.start || z < 0 ? (cuts.start?.[0] ?? 0) : 0;
	const end = joints.end || z < 0 ? (cuts.end?.[0] ?? 0) : 0;
	const toStart = Math.max(0, 1 - x / mitreZone);
	const toEnd = Math.max(0, 1 - (width - x) / mitreZone);
	return z * (start * toStart + end * toEnd);
}

/** Expresses the world planes of the party walls in the frame of a wall. */
export function localPartyPlanes({ scope, partyPlanes }: EcoWall): CutPlane[] {
	const { origin, u, w } = scope;
	return partyPlanes.map(({ x, z, offset }) => ({
		x: x * u[0] + z * u[2],
		z: x * w[0] + z * w[2],
		offset: offset - x * origin[0] - z * origin[2]
	}));
}
