/** Bamboo tubes at LOD 2: one folded skin per storey with dark diamonds for the round mouths. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type FrameWall, triangleShare } from '../core/eco-frame.ts';
import { rollOf } from '../core/eco-layout.ts';
import { WEAVE } from './bamboo-tubes-barrel.ts';
import type { TubeLot, TubeStorey } from './bamboo-tubes-layout.ts';

/** Mouth or pair of neighboring mouths. */
interface Opening {
	readonly key: string;
	readonly x: number;
	readonly half: number;
}

/** Lift of the mouths above the skin, in meters. */
const LIFT = 0.03;
/** Share of the fold that a mouth covers in height. */
const RISE = 0.66;
/** Triangles of one storey of the skin, and of a mouth that may be cut at a corner zone. */
const SKIN_TRIANGLES = 12;
const MOUTH_TRIANGLES = 2.6;

/** Closes the full facade zone of a wall; every storey folds forward by `reach`. */
export function buildDistantTubes(
	frame: FrameWall,
	storeys: readonly TubeStorey[],
	reach: number
): void {
	const { tier, wall, opaque, glass } = frame;
	const { width } = wall;
	const { timber, glass: pane } = MaterialRole;
	for (const { storey, y, lots } of storeys) {
		const { y0, y1 } = storey;
		const z = Math.min(reach, tier.outReach);
		opaque.paint(0.25 + 0.5 * rollOf(tier, 'weave', storey.index), WEAVE, 0.9);
		opaque.quad(timber, 0, y0, 0, width, y0, 0, width, y, z, 0, y, z);
		opaque.quad(timber, 0, y, z, width, y, z, width, y1, 0, 0, y1, 0);
		const rise = (y1 - y) * RISE;
		const [front, tip] = [z + LIFT, z * (1 - RISE) + LIFT];
		const openings = mergePairs(lots).map((mouth) => ({
			...mouth,
			drift: rollOf(tier, 'window', `${mouth.key}/${storey.index}`)
		}));
		const room = triangleShare(frame, { width, height: storey.height }) - SKIN_TRIANGLES;
		// Dense walls close some mouths instead of exceeding the budget.
		const share = room / MOUTH_TRIANGLES / openings.length;
		for (const { x, half, drift } of openings.filter((mouth) => mouth.drift <= share)) {
			glass.paint(drift, 0.2, 0.75);
			glass.quad(pane, x, y - rise, tip, x + half, y, front, x - half, y, front);
			glass.quad(pane, x - half, y, front, x + half, y, front, x, y + rise, tip);
		}
	}
}

/** Joins neighboring mouths of a cluster into one wide opening. */
function mergePairs(lots: readonly TubeLot[]): Opening[] {
	const openings: Opening[] = [];
	let previous: TubeLot | undefined;
	for (const lot of lots) {
		if (!lot.isForward) {
			previous = undefined;
			continue;
		}
		const { key, x, width } = lot;
		if (previous === undefined) openings.push({ key, x, half: width * 0.36 });
		else openings[openings.length - 1] = { key, x: x - width / 2, half: width * 0.8 };
		previous = previous === undefined ? lot : undefined;
	}
	return openings;
}
