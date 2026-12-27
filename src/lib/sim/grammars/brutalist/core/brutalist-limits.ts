/** Owns the mesh budgets of the Brutalist LODs and the one check against them. */

import type { FacadeMesh } from '../../facade/facade-types.ts';

/** Largest vertex and triangle count of a mesh, summed over both streams. */
export type MeshLimits = readonly [vertices: number, triangles: number];

/** Combined limits for each facade LOD; all of them stay below 16-bit GPU vertex addressing. */
export const BRUTALIST_LIMITS: readonly MeshLimits[] = [
	[60000, 48000],
	[20000, 14000],
	[3200, 1600]
];

/** Whether both streams of a mesh together stay within the limits. */
export function fitsMesh({ stats }: FacadeMesh, [vertices, triangles]: MeshLimits): boolean {
	return stats.vertices <= vertices && stats.triangles <= triangles;
}
