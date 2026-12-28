/** Walls of a tier: corner cuts, joints, mitre zones, solar exposure and safe offsets. */

import type { Scope } from '../../../envelope/envelope-scope.ts';
import { type CornerCuts, cornerCut } from '../../facade/corner-profile.ts';
import type { CutPlane } from './eco-polygon.ts';
import type { EcoSite } from './eco-site.ts';

/** Wall ends whose relief continues on the neighboring wall; every other end is closed flat. */
export interface WallJoints {
	readonly start: boolean;
	readonly end: boolean;
}

/** Vertical wall of a tier with its corner cuts and position around the ring. */
export interface EcoWall {
	readonly scope: Scope;
	/** Length and height in meters. */
	readonly width: number;
	readonly height: number;
	readonly cuts: CornerCuts;
	readonly joints: WallJoints;
	/**
	 * Length at either end over which relief fans out to the corner bisector, in meters. Drum facets
	 * and roofs fan over their full width.
	 */
	readonly mitreZone: number;
	/** Blind wall shared with a neighbor; it carries no relief. */
	readonly isParty: boolean;
	/** World planes of the party walls that this wall stands behind; its relief ends there. */
	readonly partyPlanes: readonly CutPlane[];
	readonly edgeIndex: number;
	/** Equal facets around the drum, or `1` for a straight wall. */
	readonly facets: number;
	/** Perimeter position of the wall start in meters. */
	readonly arc: number;
	/** Cosine between the outward normal and the sun, `[-1, 1]`. */
	readonly sunDot: number;
	/** Cosine between the wall direction +x and the sun, `[-1, 1]`. */
	readonly sunSide: number;
}

/** Safe offsets of a whole ring of walls in meters. */
export interface WallReach {
	/** Largest inward offset of a roof before a wall of the inset ring vanishes. */
	readonly inReach: number;
	/** Largest safe projection between inner corners. */
	readonly outReach: number;
}

/** Reach of roofs on rings with inner corners, whose insets collide early, in meters. */
const CONCAVE_REACH = 1.6;
/** Share of the mitre zone that relief between two inner corners may fill. */
const OUT_SHARE = 0.9;
/** Longest corner zone; relief behind the wall must stay shallower than this, in meters. */
export const MITRE_ZONE = 4;
const CONTACT = 1e-3;

/** The same wall with a mitre over its full width, for roofs deeper than `MITRE_ZONE`. */
export function fanned(wall: EcoWall): EcoWall {
	return { ...wall, mitreZone: wall.width };
}

/** Prepares the walls of one tier in ring order. */
export function planWalls(scopes: readonly Scope[], site: EcoSite): EcoWall[] {
	const [sunX, sunZ] = site.sun;
	const widths = scopes.map(({ size }) => size[0]);
	const isRound = scopes.every(({ context }) => context.smoothEdge);
	const isRegular = Math.max(...widths) - Math.min(...widths) < CONTACT;
	const facets = isRound && isRegular ? scopes.length : 1;
	const isPartyAt = (i: number) =>
		scopes[(i + scopes.length) % scopes.length].context.edgeRole === 'party';
	const parties = scopes.filter(({ context }) => context.edgeRole === 'party').map(planeOf);
	let arc = 0;
	return scopes.map((scope, i) => {
		const [width, height] = scope.size;
		const [start, end] = [cornerCut(scope, scopes, 0), cornerCut(scope, scopes, 1)];
		const isParty = isPartyAt(i);
		arc += width;
		return {
			scope,
			width,
			height,
			cuts: { width, start, end },
			joints: {
				start: start !== null && isPartyAt(i - 1) === isParty,
				end: end !== null && isPartyAt(i + 1) === isParty
			},
			isParty,
			partyPlanes: parties.filter((plane) => isBehind(scope, plane)),
			edgeIndex: scope.context.edgeIndex,
			facets,
			mitreZone: facets > 1 ? width : Math.min(MITRE_ZONE, width / 2),
			arc: arc - width,
			sunDot: scope.w[0] * sunX + scope.w[2] * sunZ,
			sunSide: scope.u[0] * sunX + scope.u[2] * sunZ
		};
	});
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

function planeOf({ origin, w }: Scope): CutPlane {
	return { x: w[0], z: w[2], offset: w[0] * origin[0] + w[2] * origin[2] };
}

/** Whether a wall lies behind a plane; walls in the plane itself or past an inner corner do not. */
function isBehind({ origin, u, size }: Scope, { x, z, offset }: CutPlane): boolean {
	const start = x * origin[0] + z * origin[2] - offset;
	const end = start + size[0] * (x * u[0] + z * u[2]);
	return Math.max(start, end) < CONTACT && Math.min(start, end) < -CONTACT;
}

/** Measures how far roofs may reach inward and relief outward around a ring. */
export function planReach(walls: readonly EcoWall[]): WallReach {
	const ends = walls.map(({ cuts, width, mitreZone }) => {
		const [start, end] = [cuts.start?.[0] ?? 0, cuts.end?.[0] ?? 0];
		// Positive at the start and negative at the end, inner corners squeeze outward relief.
		return { width, spread: end - start, squeeze: Math.max(0, start, -end) / mitreZone };
	});
	const isConvex = ends.every(({ squeeze }) => squeeze === 0);
	const inward = ends.map(({ width, spread }) => (spread > 0 ? width / spread : Infinity));
	const outward = ends.map(({ squeeze }) => (squeeze > 0 ? OUT_SHARE / squeeze : Infinity));
	return {
		inReach: Math.min(...inward, isConvex ? Infinity : CONCAVE_REACH),
		outReach: Math.min(...outward)
	};
}
