/** Writes closed cast blocks that stand in front of a recessed wall and sink into it. */

import type { SurfacePoint } from './brutalist-frame.ts';
import { DOWN, patch, UP, WALL } from './brutalist-patch.ts';
import type { BrutalistWriter } from './brutalist-writer.ts';

/** Depth in meters by which a block sinks into the concrete behind it. */
export const EMBED = 0.1;

/** Corners from the lower left counterclockwise as seen from outside; top and bottom stay level. */
export type BlockFace = readonly [SurfacePoint, SurfacePoint, SurfacePoint, SurfacePoint];

/** Faces that a block leaves out: the caller closes the front, and the next block an end. */
interface OpenFaces {
	readonly front?: boolean;
	readonly start?: boolean;
	readonly end?: boolean;
}

/** Closes the body between a front and a back face of planar sides, except for its open faces. */
export function castBlock(
	opaque: BrutalistWriter,
	front: BlockFace,
	back: BlockFace,
	open: OpenFaces = {}
): void {
	const [a, b, c, d] = front;
	const [e, f, g, h] = back;
	if (!open.front) opaque.strip(front, WALL);
	opaque.strip([f, e, h, g], WALL);
	opaque.strip([d, c, g, h], WALL);
	opaque.strip([e, f, b, a], WALL);
	// Depth runs along a side, so the finish keeps its metric scale.
	if (!open.start) opaque.strip([alongside(e, a), a, d, alongside(h, d)], WALL);
	if (!open.end) opaque.strip([b, alongside(f, b), alongside(g, c), c], WALL);
}

/**
 * Raises a body over a level outline, counterclockwise as seen from above.
 *
 * @param open - Whether a neighbor shares and so omits the side that starts at a corner.
 */
export function castOutline(
	opaque: BrutalistWriter,
	low: readonly SurfacePoint[],
	high: readonly SurfacePoint[],
	open: (corner: number) => boolean
): void {
	patch(opaque, low, [], DOWN, WALL);
	patch(opaque, high, [], UP, WALL);
	for (const [i, foot] of low.entries()) {
		if (open(i)) continue;
		const j = (i + 1) % low.length;
		opaque.strip([foot, alongside(low[j], foot), alongside(high[j], high[i]), high[i]], WALL);
	}
}

function alongside(back: SurfacePoint, front: SurfacePoint): SurfacePoint {
	return { ...back, u: front.u + back.point.distanceTo(front.point) };
}
