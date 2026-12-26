/** Names the curated aperture patterns of the screen and fits their detail to each LOD. */

import type { FacadeLod } from '../../facade/facade-types.ts';
import type { BrutalistPattern } from '../brutalist-params.ts';
import { simplifyRings } from '../core/simplify-ring.ts';
import { braid, chladni, moire } from './fields.ts';
import { crystal, karst, voronoi } from './mineral-cells.ts';
import type { WallPattern } from './pattern-types.ts';
import { meander, truchet } from './strands.ts';
import { cairo, girih, type ModularPattern, weave } from './tilings.ts';

/** Seeded cells, which keep their module and drop their smallest apertures on large walls. */
const CELL_PATTERNS: Partial<Record<BrutalistPattern, WallPattern>> = { voronoi, karst, crystal };

/** Repeated modules, which join neighbors on large or distant walls. */
const MODULAR_PATTERNS: Partial<Record<BrutalistPattern, ModularPattern>> = {
	chladni,
	moire,
	cairo,
	girih,
	truchet,
	weave,
	braid,
	meander
};

/** Lattice steps joined into one module, from the authored one to the last resort, per LOD. */
const MERGES = [
	[1, 1.5, 2],
	[1, 1.5, 2, 3],
	[1, 2, 3, 4, 6]
] as const;
/** Largest deviation from the exact curve per LOD, in meters. */
const TOLERANCE = [0.025, 0.08, 0.28] as const;

/**
 * Returns the laws of a curated pattern from the richest to the coarsest, or undefined for a name
 * that this registry does not hold.
 */
export function curatedPatterns(name: BrutalistPattern, lod: FacadeLod): WallPattern[] | undefined {
	const cells = CELL_PATTERNS[name];
	const modules = MODULAR_PATTERNS[name];
	if (cells) return [(chart, design) => simplifyRings(cells(chart, design), TOLERANCE[lod])];
	return (
		modules &&
		MERGES[lod].map(
			(merge) => (chart, design) =>
				simplifyRings(modules(chart, design, merge), TOLERANCE[lod] * merge)
		)
	);
}
