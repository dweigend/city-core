/** Solid masonry field with a deep arched or ovoid loggia and its brick ring. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point, Point2 } from '../core/eco-curve.ts';
import { insetOutline, type Opening, traceOutlines, type WallField } from '../core/eco-opening.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Loggia in a wall field, in meters. */
export interface LoggiaSpec {
	readonly field: WallField;
	readonly opening: Opening;
	/** Face of the masonry and plane of the thermal wall behind the loggia. */
	readonly face: number;
	readonly back: number;
	/** Rays of the outline. */
	readonly count: number;
}

/** `matMeta.z` of terracotta masonry. */
const TERRACOTTA = 0.5;
/** Projection and relative size of the brick ring around the opening. */
const RING = 0.1;
const RING_SCALE = 1.12;

/** Builds the masonry field, a raised ring and the reveal down to the thermal wall. */
export function buildLoggia(surface: OrganicSurface, spec: LoggiaSpec): void {
	const { field, opening, face, back, count } = spec;
	const outlines = traceOutlines(field, opening, count);
	const flat = (outline: readonly Point2[], z: number) => outline.map(([x, y]): Point => [x, y, z]);
	const inner = outlines.opening;
	const role = MaterialRole.accent;
	const hasRing = surface.lod === 0;
	const crest = flat(inner, hasRing ? face + RING : face);
	const outer = hasRing ? insetOutline(inner, opening, RING_SCALE, face) : crest;
	surface.paint(0.5, TERRACOTTA, 0.92);
	surface.loft(role, [flat(outlines.field, face), outer]);
	if (hasRing) {
		surface.paint(0.72, TERRACOTTA, 0.95);
		surface.loft(role, [outer, crest]);
	}
	surface.paint(0.4, TERRACOTTA, 0.6);
	surface.loft(role, [crest, flat(inner, back)]);
}
