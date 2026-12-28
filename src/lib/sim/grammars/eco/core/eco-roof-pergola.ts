/** Timber pergola of a roof park: two beam lines on posts that carry crossing rafters. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from './eco-curve.ts';
import { bayBorders, divideBays, type EcoContext, type EcoWall, MITRE_ZONE } from './eco-layout.ts';
import { MEMBER_SIDES } from './eco-organs.ts';
import type { OrganicSurface } from './eco-surface.ts';

/** Pergola behind one wall, in meters. */
export interface Pergola {
	/** Foot of the posts and underside of the beams. */
	readonly y0: number;
	readonly y1: number;
	/** Depths of the beam lines near the edge and toward the center. */
	readonly outer: number;
	readonly inner: number;
}

/** Largest depth of the inner beam line; rafters project beyond it within the mitre zone. */
export const PERGOLA_DEPTH = MITRE_ZONE - 0.8;
/** Height of the beams on the posts. */
export const PERGOLA_BEAM = 0.2;
/** Distance between pergola rafters at LOD 0 and 1; LOD 2 omits the pergola. */
const RAFTER_STEP = [0.9, 2.1, Infinity] as const;

/** Builds the frame and evenly spaced rafters across it. */
export function buildPergola(
	context: EcoContext,
	wall: EcoWall,
	surface: OrganicSurface,
	pergola: Pergola
): void {
	const { width } = wall;
	const { y1, outer, inner } = pergola;
	const top = y1 + PERGOLA_BEAM;
	buildPergolaFrame(context, wall, surface, pergola);
	const count = Math.max(1, Math.round(width / RAFTER_STEP[context.lod]));
	const rafter = { y0: top - 0.03, y1: top + 0.12, z0: inner - 0.35, z1: outer + 0.35 };
	for (let i = 0; i < count; i++) {
		const x = ((i + 0.5) * width) / count;
		surface.wallBox(MaterialRole.timber, { x0: x - 0.04, x1: x + 0.04, ...rafter });
	}
}

/** Builds two beam lines on posts at the bay borders. */
export function buildPergolaFrame(
	context: EcoContext,
	wall: EcoWall,
	surface: OrganicSurface,
	{ y0, y1, outer, inner }: Pergola
): void {
	surface.paint(0.5, 0.1, 0.95);
	for (const z of [outer, inner]) {
		const beam = { y0: y1, y1: y1 + PERGOLA_BEAM, z0: z - 0.06, z1: z + 0.06 };
		surface.wallBox(MaterialRole.timber, { x0: 0, x1: wall.width, ...beam });
		for (const x of bayBorders(divideBays(wall, context.params.bay))) {
			const path: Point[] = [
				[x, y0, z],
				[x, y1 + 0.05, z]
			];
			surface.tube(MaterialRole.timber, path, 0.08, MEMBER_SIDES[context.lod]);
		}
	}
}
