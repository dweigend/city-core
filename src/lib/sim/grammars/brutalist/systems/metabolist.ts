/** Plugs capsules into a flush frame and leaves loggias between them. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { foldBounds } from '../core/brutalist-frame.ts';
import { wallFrames } from '../core/brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { type StepCell, type StepWall, stepLattice, stepUnit } from '../core/step-lattice.ts';
import { solveSteps } from '../core/step-map.ts';
import { buildStepShell } from '../core/step-shell.ts';
import { collapseCapsules, FLUSH, POD, VOID } from './capsule-collapse.ts';

/** Inward step of each state; pods lie on the authored wall plane. */
const STEPS: Readonly<Record<number, number>> = { [POD]: 0, [FLUSH]: 1, [VOID]: 2 };
/** Window width as a share of the bay. */
const OPENINGS: Readonly<Record<number, number>> = { [POD]: 0.62, [FLUSH]: 0.42, [VOID]: 0.86 };

/**
 * Collapses every wall into pods, flush bays and voids over groups of `order` storeys. `solid` is
 * the share of flush bays; `cut: 0` leaves out the voids.
 */
export function buildMetabolist(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod
): FacadeMesh {
	const { bay, depth, order, solid, cut, covered } = design;
	const frames = wallFrames(tier);
	const unit = stepUnit(frames, depth, STEPS[VOID]);
	const lattice = stepLattice(frames, foldBounds(tier, design), { bay, unit });
	const { walls, limits } = lattice;
	const rows = Math.ceil((lattice.levels.length - 1) / order);
	const states = new Map(
		walls.map((wall, i) => {
			const corners = cornerSides(walls, i);
			const domain = (at: number, row: number) => {
				const last = at === wall.bays - 1;
				if ((at === 0 && corners.start) || (last && corners.end)) return FLUSH;
				const inner = at > 0 && !last && row > 0 && row < rows - 1;
				const hollow = cut > 0 && inner && limits[wall.first + at] >= STEPS[VOID];
				return FLUSH | (row > 0 ? POD : 0) | (hollow ? VOID : 0);
			};
			const { bays, frame } = wall;
			const field = { bays, rows, key: frame.key, seed: tier.seed, domain, flush: solid };
			return [wall, collapseCapsules(field)] as const;
		})
	);
	const state = ({ wall, bay, row }: StepCell) =>
		states.get(wall)?.[Math.floor(row / order) * wall.bays + bay] ?? FLUSH;
	const map = solveSteps(lattice, (cell) => STEPS[state(cell)], covered);
	return buildStepShell(tier, design, lod, { map, opening: (cell) => OPENINGS[state(cell)] });
}

/** Whether a wall meets another free wall at its start and end; both then keep a flush corner. */
function cornerSides(walls: readonly StepWall[], index: number) {
	const free = (at: number) => !walls[(at + walls.length) % walls.length].frame.party;
	return { start: free(index - 1), end: free(index + 1) };
}
