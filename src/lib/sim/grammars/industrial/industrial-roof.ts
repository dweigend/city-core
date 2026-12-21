/** Earcut decks for roofs and exposed setback terraces. */

import { Earcut } from 'three/src/extras/Earcut.js';
import { ringCentroid } from '../../envelope/ring-mitre.ts';
import { sampleProfileRing } from '../../envelope/volume-profile.ts';
import { type Edge, edges, type Ring, type Shape } from '../../grid/planar-geometry.ts';
import { PointPool } from '../../grid/point-pool.ts';
import { groupComponents, membership, partition, trace } from '../../grid/region-boundary.ts';
import type { Vec3 } from '../../ports.ts';
import type { IndustrialMeshWriter, IndustrialMeta, IndustrialVertex } from './industrial-mesh.ts';
import { SurfaceMeta } from './industrial-surfaces.ts';
import type { BuildingLattice } from './industrial-topology.ts';

/** Upward face direction for horizontal decks. */
export const UP: Vec3 = [0, 1, 0];

/** Emits each flat top after subtracting the footprints of tiers immediately above it. */
export function emitRoofs(mesh: IndustrialMeshWriter, lattice: BuildingLattice): void {
	for (const tier of lattice.tiers) {
		if (tier.volume.openTop) continue;
		const y = tier.volume.topY;
		const ring = tier.profile[tier.profile.length - 1].ring;
		const cover = lattice.tiers
			.filter(({ volume }) => volume.bottomY <= y && volume.topY > y)
			.map(({ profile }) => sampleProfileRing(profile, y));
		for (const component of exposedDeck(ring, cover)) {
			emitDeck(mesh, component, y, UP, SurfaceMeta.roof);
		}
	}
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
