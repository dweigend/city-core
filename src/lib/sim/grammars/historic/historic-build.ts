/** Headless historic facade assembly, from full relief (LOD 0) to flat procedural cells (LOD 2). */

import type { Envelope } from '../../envelope/envelope.ts';
import { hashSeed } from '../../seeded-random.ts';
import { type FacadeLod, type FacadeMesh, MaterialRole as Role } from '../facade/facade-types.ts';
import { MeshWriter } from '../facade/mesh-writer.ts';
import { Surface } from '../facade/surface-frame.ts';
import { balcony } from './historic-balcony.ts';
import { crown } from './historic-crown.ts';
import { basementLights, bayProjection, moldings } from './historic-moldings.ts';
import type { HistoricParams } from './historic-params.ts';
import { historicWalls, type WallSite } from './historic-topology.ts';
import { windowCell } from './historic-window.ts';

/** Initial vertex capacity per LOD for the opaque and glass streams. */
const OPAQUE_CAPACITY = [16384, 3072, 256] as const;
const GLASS_CAPACITY = [2048, 512, 16] as const;
/** Visibility channel of glazing, read by the glass shader. */
const GLASS_VISIBILITY = 0.71;
/** Peak tint drift amplitude at `variation = 1`. */
const DRIFT_AMPLITUDE = 0.29;

/** Builds world-space geometry in meters; the Envelope seed keys the per-bay variation (A6). */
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
		const site = { solid, glass: new Surface(wall.scope, glazing, lod, wall.limits), wall, params };
		masonry.drift = glazing.drift = masonry.phase = 0;
		masonry.visibility = 1;
		stats.openings += crown(site);
		if (wall.party) {
			solid.panel(Role.wall, 0, wall.width, 0, wall.height, 0);
			continue;
		}
		stats.openings += dressWall(site, envelope.seed);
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
function dressWall(site: WallSite, seed: number): number {
	const { solid, glass, wall, params } = site;
	const { bays, floors, scope } = wall;
	if (solid.lod === 2 || (solid.lod === 1 && scope.context.edgeIndex % 2 === 1)) {
		distantWall(site);
		return bays.length * floors.length;
	}
	moldings(site);
	let openings = 0;
	for (const bay of bays) {
		// Stable per-bay tint drift in ±variation · DRIFT_AMPLITUDE / 2.
		const sample = hashSeed(seed, 'historic-bay', `${scope.key}/${bay.key}`) / 4294967296;
		solid.mesh.drift = glass.mesh.drift = params.variation * (sample - 0.5) * DRIFT_AMPLITUDE;
		bayProjection(site, bay);
		if (wall.primary && !solid.lod && params.detailLevel > 0.4) basementLights(site, bay);
		for (const floor of floors) {
			const depth = floor.index > 0 && floor.top <= bay.oriel.top ? bay.oriel.depth : 0;
			openings += windowCell(site, bay, floor, depth);
			balcony(site, bay, floor, depth);
		}
	}
	return openings;
}

/**
 * Keeps the exact story heights and central pitch; one quad spans a whole floor. Distant quads
 * encode `arch`, balcony depth and spread in `matMeta.yzw` and the bay grid in their UVs.
 */
function distantWall({ solid, wall, params }: WallSite): void {
	const { width, margin, bays, floors, height } = wall;
	const base = floors[0].bottom;
	const pitch = bays[Math.floor(bays.length / 2)].width;
	const span = (width * 0.5 - margin) / pitch;
	solid.panel(Role.plinth, 0, width, 0, base, 0);
	solid.panel(Role.wall, 0, margin, base, height, 0);
	solid.panel(Role.wall, width - margin, width, base, height, 0);
	solid.panel(Role.trim, margin, width - margin, floors[floors.length - 1].top, height, 0);
	solid.mesh.drift = params.arch;
	solid.mesh.phase = params.balconies ? params.balconyDepth : 0;
	solid.mesh.visibility = params.balconySpread;
	for (const floor of floors) {
		solid.panel(Role.distant, margin, width - margin, floor.bottom, floor.top, 0);
		solid.mesh.cells(0.5 - span, 0.5 + span, floor.index);
	}
}
