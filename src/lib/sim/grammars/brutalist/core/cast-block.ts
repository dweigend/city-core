/** Writes closed cast blocks that stand in front of a recessed wall and sink into it. */

import type { SurfacePoint } from './brutalist-frame.ts';
import { WALL } from './brutalist-patch.ts';
import type { BrutalistWriter } from './brutalist-writer.ts';

/** Depth in meters by which a block sinks into the concrete behind it. */
export const EMBED = 0.1;

/** Corners from the lower left counterclockwise as seen from outside; top and bottom stay level. */
export type BlockFace = readonly [SurfacePoint, SurfacePoint, SurfacePoint, SurfacePoint];

/**
 * Closes the body between a front and a back face of planar sides.
 *
 * @param open - Leaves out the front, which the caller closes along the same corners.
 */
export function castBlock(
	opaque: BrutalistWriter,
	front: BlockFace,
	back: BlockFace,
	open = false
): void {
	const [a, b, c, d] = front;
	const [e, f, g, h] = back;
	if (!open) opaque.strip(front, WALL);
	opaque.strip([f, e, h, g], WALL);
	opaque.strip([d, c, g, h], WALL);
	opaque.strip([e, f, b, a], WALL);
	// Depth runs along a side, so the finish keeps its metric scale.
	opaque.strip([alongside(e, a), a, d, alongside(h, d)], WALL);
	opaque.strip([b, alongside(f, b), alongside(g, c), c], WALL);
}

function alongside(back: SurfacePoint, front: SurfacePoint): SurfacePoint {
	return { ...back, u: front.u + back.point.distanceTo(front.point) };
}
