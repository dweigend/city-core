/** Elevation and water of natural ground, and the point queries that planting needs on it. */

import type { Vec3 } from '../../ports.ts';
import { nearestOpening } from './opening-distance.ts';
import { type SurfaceField, sampleField } from './surface-field.ts';
import { type PlantingSurface, surfaceToWorld } from './surfaces.ts';

/** Sampled ground below one planting surface. */
export interface GroundRelief {
	/** World elevation in meters. */
	readonly elevation: SurfaceField;
	/** 1 on dry ground, 0 under water and outside of the Terrain. */
	readonly dry: SurfaceField;
}

/** World point at `lift` meters above the surface. Natural ground follows its relief. */
export function pointAbove(surface: PlantingSurface, u: number, v: number, lift: number): Vec3 {
	if (!surface.relief) return surfaceToWorld(surface, u, v, lift);
	const [x, , z] = surfaceToWorld(surface, u, v, 0);
	return [x, sampleField(surface.relief.elevation, u, v) + lift, z];
}

/** True where all samples around a point are dry. Decks are always dry. */
export function isDry({ relief }: PlantingSurface, u: number, v: number): boolean {
	return !relief || sampleField(relief.dry, u, v) >= 1;
}

/** True on dry natural ground outside of buildings. Decks are open everywhere. */
export function isOpenGround(surface: PlantingSurface, u: number, v: number): boolean {
	if (!surface.relief) return true;
	return isDry(surface, u, v) && nearestOpening(surface.obstacles, u, v).distance > 0;
}

/** Largest height in meters between the surface plane and its relief. */
export function reliefReach({ origin, relief }: PlantingSurface): number {
	if (!relief) return 0;
	return relief.elevation.data.reduce((reach, y) => Math.max(reach, Math.abs(y - origin[1])), 0);
}
