/** Battered wall field around one splayed reveal with its pane, transoms, or the back of a niche. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { buildFacet } from '../core/eco-member.ts';
import {
	halfWidthAt,
	insetOutline,
	type Opening,
	traceOutlines,
	type WallField
} from '../core/eco-opening.ts';
import type { WallSurfaces } from '../core/eco-surface.ts';

/** Wall field with one opening, in meters. */
export interface RevealSpec {
	readonly field: WallField;
	readonly opening: Opening;
	/** Depth of the wall face at the lower and the upper edge of the field. */
	readonly faces: readonly [lower: number, upper: number];
	readonly reveal: number;
	/** Rays of the outline. */
	readonly count: number;
	/** Closes the reveal with earth instead of glass. */
	readonly isNiche: boolean;
	/** Stable tint of the pane, `[0, 1]`. */
	readonly drift: number;
	/** Floor levels behind the pane. */
	readonly floors: readonly number[];
}

/** `matMeta.z` of warm earth accents. */
const WARM = 0.5;
/** Size of the pane relative to the outer edge of the splay. */
const PANE_SCALE = 0.72;
const TRANSOM = 0.12;

/** Builds the field, its splayed reveal and the pane or niche behind it. */
export function buildReveal({ opaque, glass }: WallSurfaces, spec: RevealSpec): void {
	const { field, opening, faces, reveal, count, isNiche, drift } = spec;
	const outlines = traceOutlines(field, opening, count);
	const slope = (faces[1] - faces[0]) / (field.y1 - field.y0);
	const faceAt = (y: number) => faces[0] + slope * (y - field.y0);
	const onFace = (points: readonly Point[]) => points.map(([x, y]): Point => [x, y, faceAt(y)]);
	const middle = faceAt((opening.y0 + opening.y1) / 2);
	const pane = middle - reveal;
	const outer = onFace(outlines.field.map(([x, y]): Point => [x, y, 0]));
	const rim = onFace(insetOutline(outlines.opening, opening, 1, 0));
	const inner = insetOutline(outlines.opening, opening, PANE_SCALE, pane);
	opaque.paint(0.5, 0.1, 0.95);
	opaque.loft(MaterialRole.wall, [outer, rim]);
	opaque.paint(0.62, WARM, 0.75);
	opaque.loft(MaterialRole.accent, [rim, inner]);
	const back = inner.slice(1);
	if (isNiche) {
		opaque.paint(0.35, WARM, 0.4);
		buildFacet(opaque, MaterialRole.accent, back);
		return;
	}
	glass.paint(drift, 0.2, 0.7);
	buildFacet(glass, MaterialRole.glass, back);
	if (opaque.lod === 0) buildTransoms({ opaque, glass }, spec, pane);
}

/** Floor edges that cross a tall pane, or one transom in a single storey. */
function buildTransoms({ opaque }: WallSurfaces, spec: RevealSpec, pane: number): void {
	const { opening, floors } = spec;
	const middle = (opening.y0 + opening.y1) / 2;
	const levels = floors.length > 0 ? floors : [middle + (opening.y1 - opening.y0) * 0.12];
	opaque.paint(0.5, 0.1, 0.7);
	for (const y of levels) {
		// The pane is scaled about the center of the opening.
		const half = halfWidthAt(opening, middle + (y - middle) / PANE_SCALE) * PANE_SCALE;
		if (half < TRANSOM) continue;
		const extent = { x0: opening.x - half - 0.02, x1: opening.x + half + 0.02 };
		const size = floors.length > 0 ? TRANSOM : TRANSOM / 3;
		const box = { ...extent, y0: y - size, y1: y + size, z0: pane - 0.04, z1: pane + 0.1 };
		opaque.wallBox(MaterialRole.timber, box);
	}
}
