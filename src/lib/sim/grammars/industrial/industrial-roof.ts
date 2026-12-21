/** Earcut decks for roofs and exposed setback terraces. */

import { Earcut } from 'three/src/extras/Earcut.js';
import { ringCentroid } from '../../envelope/ring-mitre.ts';
import { sampleProfileRing } from '../../envelope/volume-profile.ts';
import { type Edge, edges, type Ring, type Shape } from '../../grid/planar-geometry.ts';
import { PointPool } from '../../grid/point-pool.ts';
import { groupComponents, membership, partition, trace } from '../../grid/region-boundary.ts';
import type { Vec3 } from '../../ports.ts';
import { bandCorners, bandSlab } from './industrial-bands.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import type { IndustrialMeshWriter, IndustrialMeta, IndustrialVertex } from './industrial-mesh.ts';
import { type RunJoint, section, type WallEdge } from './industrial-sections.ts';
import { SurfaceMeta } from './industrial-surfaces.ts';
import type { BuildingLattice, TierLattice } from './industrial-topology.ts';

/** Upward face direction for horizontal decks. */
export const UP_AXIS: Vec3 = [0, 1, 0];
export { UP_AXIS as UP };

/** Heights of a roof parapet's wall course and of its trim course in meters. */
export const ROOF_PARAPET = 0.65;
export const COPING = 0.09;

/** Height of the parapet including its coping above the deck in meters. */
export function parapetRise(tier: TierLattice): number {
	return (tier.volume.isTerrace ? 0.55 : ROOF_PARAPET) + COPING;
}

/** Narrowest terrace, wall face to wall face, whose parapet stays clear of the tier above. */
const MIN_TERRACE = 0.4;
/** Meters within which a deck edge follows its wall; 32-bit rings far from the origin need the slack. */
const ON_WALL = 1e-3;

/**
 * Height by which a distant LOD 2 roof and its walls rise above the deck to keep the parapet's
 * silhouette. Zero where a tier above meets the wall face and would share its plane.
 */
export function distantRise({ volume, profile }: TierLattice, lattice: BuildingLattice): number {
	if (volume.openTop) return 0;
	const { ring } = profile[profile.length - 1];
	const clear = tiersAbove(lattice, volume.topY).every(
		(upper) => ringGap(upper, ring) >= MIN_TERRACE && ringGap(ring, upper) >= MIN_TERRACE
	);
	return clear ? ROOF_PARAPET + COPING : 0;
}

/**
 * Emits a roof or terrace, clipping its deck against tiers immediately above it. A crown carries no
 * parapet and takes the coping tone, so it stands out from the main deck in views from above.
 */
export function emitRoof(
	mesh: IndustrialMeshWriter,
	members: IndustrialMembers,
	tier: TierLattice,
	lattice: BuildingLattice,
	parapet: boolean
): void {
	if (tier.volume.openTop) return;
	const rise = parapet && members.lod === 2 ? distantRise(tier, lattice) : 0;
	const y = tier.volume.topY + rise;
	const ring = tier.profile[tier.profile.length - 1].ring;
	const deck = exposedDeck(ring, tiersAbove(lattice, y));
	const meta = parapet ? SurfaceMeta.roof : SurfaceMeta.cap;
	for (const component of deck) emitDeck(mesh, component, y, UP_AXIS, meta);
	if (parapet && members.lod < 2) emitParapets(members, tier, deck);
}

/** Sections at `y` of every tier that stands on or passes through that elevation. */
function tiersAbove({ tiers }: BuildingLattice, y: number): Ring[] {
	return tiers
		.filter(({ volume }) => volume.bottomY <= y && volume.topY > y)
		.map(({ profile }) => sampleProfileRing(profile, y));
}

/** Shortest distance from the corners of one ring to the edges of another in meters. */
function ringGap(corners: Ring, ring: Ring): number {
	const gaps = corners.flatMap(([x, z]) =>
		edges(ring).map(([a, b]) => {
			const [run, rise] = [b[0] - a[0], b[1] - a[1]];
			const share = ((x - a[0]) * run + (z - a[1]) * rise) / (run * run + rise * rise || 1);
			const t = Math.min(1, Math.max(0, share));
			return Math.hypot(x - a[0] - run * t, z - a[1] - rise * t);
		})
	);
	return Math.min(...gaps);
}

function emitParapets(members: IndustrialMembers, tier: TierLattice, deck: readonly Shape[]): void {
	const edgeSections = deck.flatMap((shape) => edges(shape[0]));
	const y = tier.volume.topY;
	const walls = tier.edgeRoles.map((_, edge) => section(tier, edge, y));
	const exposed = walls.map((wall) => spansOnEdge(wall, edgeSections));
	const full = (edge: number) => exposed[edge].some(([start, end]) => start === 0 && end === 1);
	for (const wall of walls) {
		for (const span of exposed[wall.edge]) emitParapet(members, tier, wall, span, full);
	}
}

function spansOnEdge(wall: WallEdge, boundary: readonly Edge[]): [number, number][] {
	const origin = wall.point(0);
	if (wall.width < 0.18) return [];
	return boundary.flatMap(([a, b]) => {
		const along = (point: readonly [number, number]) => {
			const x = point[0] - origin.x;
			const z = point[1] - origin.z;
			if (Math.abs(wall.outward.x * x + wall.outward.z * z) > ON_WALL) return NaN;
			return (wall.tangent.x * x + wall.tangent.z * z) / wall.width;
		};
		const [start, end] = [along(a), along(b)].sort((a, b) => a - b);
		const lo = start * wall.width < ON_WALL ? 0 : start;
		const hi = (1 - end) * wall.width < ON_WALL ? 1 : end;
		return (hi - lo) * wall.width > 0.18 ? [[lo, hi]] : [];
	});
}

function emitParapet(
	members: IndustrialMembers,
	tier: TierLattice,
	wall: WallEdge,
	[lo, hi]: readonly [number, number],
	full: (edge: number) => boolean
): void {
	const span: WallEdge = {
		...wall,
		width: wall.width * (hi - lo),
		point: (u, w) => wall.point(lo + (hi - lo) * u, w)
	};
	const joint: RunJoint = (edge) => (lo === 0 && hi === 1 && full(edge) ? 'mitre' : 0);
	const height = parapetRise(tier) - COPING;
	const thickness = Math.min(0.31, span.width * 0.32);
	bandSlab(members, span, [-thickness, 0], height, joint, 'wall');
	const crown: WallEdge = {
		...span,
		y: span.y + height,
		point: (u, w) => span.point(u, w).setY(span.y + height)
	};
	const lip = Math.min(0.07, thickness * 0.3);
	const exposed: readonly [number, number] = [-thickness - lip, lip];
	const permitsLip =
		tier.edgeRoles[wall.edge] !== 'party' && members.fits(bandCorners(crown, exposed, joint));
	bandSlab(members, crown, permitsLip ? exposed : [-thickness - lip, 0], COPING, joint, 'trim');
}

/** Triangulates a horizontal deck with optional holes and an explicit up or down orientation. */
export function emitDeck(
	mesh: IndustrialMeshWriter,
	rings: Shape,
	y: number,
	outward: Vec3,
	meta: IndustrialMeta
): void {
	const points = [...rings[0]];
	const holes: number[] = [];
	for (const hole of rings.slice(1)) {
		holes.push(points.length);
		points.push(...hole);
	}
	const [originX, originZ] = ringCentroid(rings[0]);
	const vertices = points.map(
		([x, z]): IndustrialVertex => ({ position: [x, y, z], uv: [x - originX, z - originZ] })
	);
	const indices = Earcut.triangulate(points.flat(), holes.length ? holes : undefined);
	for (let i = 0; i < indices.length; i += 3) {
		mesh.triangle(
			[vertices[indices[i]], vertices[indices[i + 1]], vertices[indices[i + 2]]],
			outward,
			meta
		);
	}
}

function exposedDeck(ring: Ring, cover: Shape): Shape[] {
	if (!cover.length) return [[ring]];
	// Grid's planar boundary predicates use positive winding in the XZ plane.
	const base = [...ring].reverse();
	const baseEdges = edges(base);
	const covers = cover.map((upper) => {
		const ring = [...upper].reverse();
		return { ring, sides: edges(ring) };
	});
	const pool = new PointPool([base, ...covers.map(({ ring }) => ring)].flat());
	const boundary: Edge[] = [];
	const candidates = partition([...baseEdges, ...covers.flatMap(({ sides }) => sides)], pool);
	for (const { edge, sources } of candidates) {
		let [left, right] = membership([base], baseEdges, edge, pool.epsilon, sources);
		for (const { ring, sides } of covers) {
			const [coveredLeft, coveredRight] = membership([ring], sides, edge, pool.epsilon, sources);
			left &&= !coveredLeft;
			right &&= !coveredRight;
		}
		if (left !== right) boundary.push(left ? edge : [edge[1], edge[0]]);
	}
	return groupComponents(trace(boundary));
}
