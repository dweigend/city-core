/** Headless historic facade assembly, from full relief (LOD 0) to flat procedural cells (LOD 2). */

import type { Envelope } from '../../envelope/envelope.ts';
import { hashSeed } from '../../seeded-random.ts';
import { type FacadeLod, type FacadeMesh, MaterialRole as Role } from '../facade/facade-types.ts';
import { MeshWriter } from '../facade/mesh-writer.ts';
import { Surface } from '../facade/surface-frame.ts';
import { balcony } from './historic-balcony.ts';
import { basementLights, bayProjection } from './historic-bay-relief.ts';
import { crown } from './historic-crown.ts';
import { moldings } from './historic-moldings.ts';
import type { HistoricParams } from './historic-params.ts';
import { historicWalls, type Wall } from './historic-topology.ts';
import { windowCell } from './historic-window.ts';

/** Initial vertex capacity per LOD for the opaque and glass streams. */
const OPAQUE_CAPACITY = [16384, 3072, 256] as const;
const GLASS_CAPACITY = [2048, 512, 16] as const;
/** Visibility channel of glazing, read by the glass shader. */
const GLASS_VISIBILITY = 0.71;
/** Peak tint drift amplitude at `variation = 1`. */
const DRIFT_AMPLITUDE = 0.29;

/**
 * Builds world-space indexed geometry in meters without mutating the Envelope.
 *
 * @param envelope - Source walls; its `seed` keys the per-bay variation (A6).
 * @param params - Validated coordinates.
 * @param lod - Level of detail.
 * @returns Opaque and glass streams plus counts.
 */
export function buildHistoric(
	envelope: Envelope,
	params: Readonly<HistoricParams>,
	lod: FacadeLod
): FacadeMesh {
	const masonry = new MeshWriter(OPAQUE_CAPACITY[lod]);
	const glazing = new MeshWriter(GLASS_CAPACITY[lod]);
	glazing.visibility = GLASS_VISIBILITY;
	const stats = { walls: 0, bays: 0, floors: 0, openings: 0 };
	for (const wall of historicWalls(envelope, params)) {
		const solid = new Surface(wall.scope, masonry, lod, wall.limits);
		const glass = new Surface(wall.scope, glazing, lod, wall.limits);
		masonry.drift = glazing.drift = masonry.phase = 0;
		masonry.visibility = 1;
		stats.openings += crown(solid, glass, wall, params);
		if (wall.party) {
			solid.panel(Role.wall, 0, wall.width, 0, wall.height, 0);
			continue;
		}
		stats.openings += dressWall(solid, glass, wall, params, envelope.seed);
		stats.walls++;
		stats.bays += wall.bays.length;
		stats.floors += wall.floors.length;
	}
	const opaque = masonry.finish();
	const glass = glazing.finish();
	const vertices = opaque.vertexCount + glass.vertexCount;
	const triangles = opaque.triangleCount + glass.triangleCount;
	return { opaque, glass, stats: { ...stats, vertices, triangles } };
}

/** Moldings, bays, windows and balconies of one exposed wall; returns its opening count. */
function dressWall(
	solid: Surface,
	glass: Surface,
	wall: Wall,
	params: Readonly<HistoricParams>,
	seed: number
): number {
	const { bays, floors } = wall;
	if (solid.lod === 2 || (solid.lod === 1 && wall.scope.context.edgeIndex % 2 === 1)) {
		distantWall(solid, wall, params);
		return bays.length * floors.length;
	}
	moldings(solid, wall, params);
	let openings = 0;
	for (const bay of bays) {
		solid.mesh.drift = glass.mesh.drift = bayDrift(params, seed, `${wall.scope.key}/${bay.key}`);
		bayProjection(solid, wall, bay);
		const dressed = wall.primary && !solid.lod && params.detailLevel > 0.4;
		if (dressed) basementLights(solid, glass, bay, floors[0].bottom);
		for (const floor of floors) {
			const depth = floor.index > 0 && floor.top <= bay.oriel.top ? bay.oriel.depth : 0;
			openings += windowCell(solid, glass, bay, floor, params, depth);
			balcony(solid, wall, bay, floor, params, depth);
		}
	}
	return openings;
}

/**
 * Keeps the exact story heights and central pitch; one quad spans a whole floor. Distant quads
 * encode `arch`, balcony depth and distribution in `matMeta.yzw` and the bay grid in their UVs.
 */
function distantWall(surface: Surface, wall: Wall, params: Readonly<HistoricParams>): void {
	const { width, margin, bays, floors, height } = wall;
	const pitch = bays[Math.floor(bays.length / 2)].width;
	const span = (width * 0.5 - margin) / pitch;
	surface.panel(Role.plinth, 0, width, 0, floors[0].bottom, 0);
	surface.panel(Role.wall, 0, margin, floors[0].bottom, height, 0);
	surface.panel(Role.wall, width - margin, width, floors[0].bottom, height, 0);
	surface.panel(Role.trim, margin, width - margin, floors[floors.length - 1].top, height, 0);
	surface.mesh.drift = params.arch;
	surface.mesh.phase = params.balconiesEnabled ? params.balcony : 0;
	surface.mesh.visibility = params.balconyDistribution;
	for (const floor of floors) {
		surface.panel(Role.distant, margin, width - margin, floor.bottom, floor.top, 0);
		surface.mesh.cells(0.5 - span, 0.5 + span, floor.index);
	}
}

/** Stable per-bay tint drift in `±variation · DRIFT_AMPLITUDE / 2`, keyed by Envelope seed (A6). */
function bayDrift(params: Readonly<HistoricParams>, seed: number, key: string): number {
	const sample = hashSeed(seed, 'historic-bay', key) / 4294967296;
	return params.variation * (sample - 0.5) * DRIFT_AMPLITUDE;
}
