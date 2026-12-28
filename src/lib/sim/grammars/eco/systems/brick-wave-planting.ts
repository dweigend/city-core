/** Planting of the brick wave: foliage that hangs over a parapet and beds on shelves. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { trace } from '../core/eco-curve.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Parapet that carries hanging plants, by wall position in meters. */
export interface DrapeSpec {
	readonly top: (x: number) => number;
	readonly front: (x: number) => number;
	/** Fullness of the foliage, `[0, 1]`. */
	readonly lushness: number;
}

/** Bed between two wall positions, in meters. */
export interface BedSpec {
	readonly x0: number;
	readonly x1: number;
	readonly back: number;
	readonly front: number;
	readonly y: number;
	readonly rise: number;
}

/** Fields of hanging foliage per bay at LOD 0, 1 and 2. */
const STRANDS = [5, 2, 1] as const;

/** Builds foliage that rises behind a parapet and trails over its face in uneven strands. */
export function buildDrape(
	surface: OrganicSurface,
	{ x0, x1 }: Pick<BedSpec, 'x0' | 'x1'>,
	{ top, front, lushness }: DrapeSpec
): void {
	const margin = (x1 - x0) * 0.04;
	const columns = trace(STRANDS[surface.lod], (t) => x0 + margin + t * (x1 - x0 - 2 * margin));
	const role = MaterialRole.accent;
	surface.paint(0.72, 0.74, 0.94);
	// The masonry covers the two edges inside of it.
	surface.sweep([null, null, role, role, role], columns, (x) => {
		const [y, z] = [top(x), front(x)];
		const swell = 0.5 + 0.5 * Math.sin(x * 5.3 + y * 2);
		const trail = lushness * (0.2 + 0.75 * swell);
		const rise = lushness * (0.75 - 0.4 * swell) + 0.12;
		return [
			[z - 0.28, y - 0.12],
			[z - 0.02, y - 0.12],
			[z - 0.02, y - trail - 0.12],
			[z + 0.16, y - 0.02],
			[z - 0.12, y + rise]
		];
	});
}

/** Builds a low planted wedge; a shelf or a planter covers its foot. */
export function buildBed(surface: OrganicSurface, spec: BedSpec): void {
	const { x0, x1, back, front, y, rise } = spec;
	const role = MaterialRole.accent;
	surface.paint(0.65, 0.73, 0.92);
	surface.sweep([null, role, role], [x0, x1], () => [
		[back, y],
		[front, y],
		[back + (front - back) * 0.45, y + rise]
	]);
}
