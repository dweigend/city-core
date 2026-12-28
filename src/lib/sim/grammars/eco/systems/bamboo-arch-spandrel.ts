/** Solid spandrels, the coarse form of arch ribs and struts. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';
import { type ArchOpening, archPath } from './bamboo-arch-curve.ts';

/** Wall between one arch and its tie beam, in meters. */
export interface SpandrelSpec {
	readonly opening: ArchOpening;
	readonly segments: number;
	readonly z: readonly [back: number, front: number];
	/** Springing heights of the arches to the left and right. */
	readonly springs: readonly [left: number, right: number];
}

/** Smallest step between two springings that needs a closing face. */
const STEP = 1e-3;

/** Builds soffit and front, and closes a side where the neighboring spandrel starts higher. */
export function buildSpandrel(surface: OrganicSurface, spec: SpandrelSpec): void {
	const { opening, segments, z, springs } = spec;
	const { x0, x1, y0, top } = opening;
	const [back, front] = z;
	const role = MaterialRole.timber;
	const path = archPath(opening, segments);
	const line = (depth: number) => path.map(([x, y]): Point => [x, y, depth]);
	surface.paint(0.55, 0.1, 0.85);
	surface.loft(role, [line(back), line(front)]);
	surface.loft(role, [line(front), path.map(([x]): Point => [x, top, front])]);
	const [left, right] = springs;
	if (left - y0 > STEP) {
		surface.quad(role, x0, y0, back, x0, y0, front, x0, left, front, x0, left, back);
	}
	if (right - y0 > STEP) {
		surface.quad(role, x1, y0, front, x1, y0, back, x1, right, back, x1, right, front);
	}
}
