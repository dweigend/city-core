/** Plans the hanging strands of all ledges and packs them by branch depth. */

import type { Ledge } from '../../contracts/surfaces.ts';
import { lushness, MIN_AMOUNT } from '../planting-density.ts';
import {
	HANGING_META_STRIDE,
	type HangingHabit,
	type HangingPlan,
	type StrandDraft
} from './hanging-types.ts';
import { type StrandCascade, strandCascade } from './strand-cascade.ts';

/** Growth character of the wisteria curtains. */
const ORGANIC = 0.75;
const FLEXIBILITY = 0.68;

/** Plans strands on every ledge. `amount` in [0, 1] sets length, branching and density. */
export function planHanging(ledges: readonly Ledge[], amount: number, seed: number): HangingPlan {
	const habit = habitOf(lushness(amount));
	const cascades = (amount > MIN_AMOUNT ? ledges : []).map((ledge) =>
		strandCascade(ledge, habit, seed)
	);
	const [first, second, third] = ([0, 1, 2] as const).map((depth) =>
		cascades.reduce((sum, cascade) => sum + cascade[depth].length, 0)
	);
	const depthEnds = [first, first + second, first + second + third] as const;
	return Object.freeze({
		strandCount: depthEnds[2],
		meta: packStrands(cascades, depthEnds),
		depthEnds,
		organic: ORGANIC,
		flexibility: FLEXIBILITY
	});
}

function habitOf(lush: number): HangingHabit {
	return {
		length: 1.6 + lush * 2.6,
		branching: 0.35 + lush * 0.45,
		density: 0.2 + lush * 0.72,
		organic: ORGANIC
	};
}

/** Writes all strands by depth and turns parent positions into global strand indices. */
function packStrands(
	cascades: readonly StrandCascade[],
	depthEnds: HangingPlan['depthEnds']
): Float32Array {
	const meta = new Float32Array(depthEnds[2] * HANGING_META_STRIDE);
	const cursor = [0, depthEnds[0], depthEnds[1]];
	for (const cascade of cascades) {
		const starts = [...cursor];
		cascade.forEach((strands, depth) => {
			for (const strand of strands) {
				const parent = depth === 0 ? -1 : starts[depth - 1] + strand.parent;
				meta.set(strandRows(strand, parent), cursor[depth]++ * HANGING_META_STRIDE);
			}
		});
	}
	return meta;
}

function strandRows(strand: StrandDraft, parent: number): number[] {
	return [
		...[...strand.anchor, strand.length],
		...[...strand.normal, strand.wallOffset],
		...[...strand.direction, strand.phase],
		...[parent, strand.parentNode, strand.depth, strand.kick]
	];
}
