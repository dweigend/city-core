/** Elastic bend of roof plants from the motion rows of `ElasticWindSim` (A5). */

import { vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Shortest plant whose tip still sinks along an arc, in meters. */
const LEAST_HEIGHT = 0.22;

/**
 * Offset of a point at `share` of the plant height. It moves with the square of the height, and the
 * sinking tip keeps the arc length.
 */
export function cantileverOffset(
	bend: Node<'vec2'>,
	share: Node<'float'>,
	height: Node<'float'>
): Node<'vec3'> {
	const at = share.clamp(0, 1.35).toVar();
	const square = at.mul(at).toVar();
	const sag = bend.dot(bend).mul(-0.5).div(height.max(LEAST_HEIGHT)).mul(square).mul(at);
	return vec3(bend.x.mul(square), sag, bend.y.mul(square));
}
