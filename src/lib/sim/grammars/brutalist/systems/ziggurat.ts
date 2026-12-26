/** Steps the body back upward, or widens it upward on buttresses, by rewriting its bay ring. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { foldBounds } from '../core/brutalist-frame.ts';
import { wallFrames } from '../core/brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { stepLattice, stepUnit } from '../core/step-lattice.ts';
import { solveSteps } from '../core/step-map.ts';
import { buildStepShell } from '../core/step-shell.ts';
import { growTrays, widenTrays } from './tray-rewrite.ts';

/** Steps that every wall should have room for. */
const MIN_STEPS = 2;

/**
 * Applies one rewrite per group of `order` storeys. The amount of `gradient` sets how readily a bay
 * steps; a positive one steps back upward and a negative one widens upward.
 */
export function buildZiggurat(tier: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	const { bay, depth, gradient, order, solid } = design;
	const frames = wallFrames(tier);
	const unit = stepUnit(frames, depth, MIN_STEPS);
	const lattice = stepLattice(frames, foldBounds(tier, design), { bay, unit });
	const count = Math.ceil((lattice.levels.length - 1) / order);
	const rate = Math.sqrt(Math.abs(gradient));
	const words = growTrays(lattice, { count, rate, seed: tier.seed });
	const trays = gradient < 0 ? widenTrays(lattice, words) : words;
	const law = ({ ring, row }: { ring: number; row: number }) =>
		trays[Math.floor(row / order)][ring];
	const map = solveSteps(lattice, law, design.covered);
	return buildStepShell(tier, design, lod, { map, opening: () => 1.2 - solid });
}
