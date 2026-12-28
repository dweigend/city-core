/** Steps the body back upward behind parapets, or widens it upward on buttresses. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import {
	cornerBays,
	isBeat,
	joinCorners,
	type StepLattice,
	stepLattice,
	stepRuns
} from '../core/step-lattice.ts';
import { solveSteps } from '../core/step-map.ts';
import { terraceParapets } from '../core/step-parapets.ts';
import { buildStepShell } from '../core/step-shell.ts';

/** Bays between two buttresses. */
const BUTTRESS_RHYTHM = 3;
/** Required ratio between the resisting and the overturning moment of a wall. */
const SAFETY = 1.55;

/** Inward steps of the whole bay ring in one storey group. */
type TrayWord = readonly number[];

/** Steps that every wall should have room for. */
const MIN_STEPS = 2;

/**
 * Applies one rewrite per group of `order` storeys. The amount of `gradient` sets how readily a bay
 * steps; a positive one steps back upward and a negative one widens upward.
 */
export function buildZiggurat(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const { gradient, order, solid } = design;
	const lattice = stepLattice(tier, design, { steps: MIN_STEPS }, drum);
	const count = Math.ceil((lattice.levels.length - 1) / order);
	const rate = Math.sqrt(Math.abs(gradient));
	const words = growTrays(lattice, { count, rate, seed: tier.seed });
	const trays = gradient < 0 ? widenTrays(lattice, words) : words;
	const law = ({ ring, row }: { ring: number; row: number }) =>
		trays[Math.floor(row / order)][ring];
	const map = solveSteps(lattice, law, design.covered);
	return buildStepShell(tier, design, lod, {
		map,
		opening: () => 1.2 - solid,
		dress: terraceParapets
	});
}

/**
 * Rewrites the flush ring `count - 1` times: `a'[i] = P(a[i - 1], a[i], a[i + 1])` recedes a bay by
 * one step when neither neighbor stands further out and its seeded draw falls below `rate`.
 * Neighbors therefore never differ by more than one step.
 */
function growTrays(
	lattice: StepLattice,
	{ count, rate, seed }: { readonly count: number; readonly rate: number; readonly seed: number }
): TrayWord[] {
	const bays = stepRuns(lattice).flatMap(({ frame, bays }) =>
		Array.from({ length: bays }, (_, bay) => ({ party: frame.party, key: `${frame.key}/${bay}` }))
	);
	const corners = cornerBays(lattice);
	const words: number[][] = [bays.map(() => 0)];
	for (let generation = 1; generation < count; generation++) {
		const word = words[generation - 1];
		const beside = (at: number, own: number) => {
			const index = (at + bays.length) % bays.length;
			return bays[index].party ? own : word[index];
		};
		const next = word.map((step, i) => {
			const waits = Math.min(beside(i - 1, step), beside(i + 1, step)) < step;
			if (waits || step >= lattice.limits[i]) return step;
			const draw = hashSeed(seed, 'tray', `${bays[i].key}/${generation}`) / 2 ** 32;
			return draw < rate ? step + 1 : step;
		});
		joinCorners(next, corners, Math.min);
		words.push(next);
	}
	return words;
}

/**
 * Turns growing setbacks upside down, so that the body widens upward. The longest overhangs of each
 * wall give way first until its bearing line resists their moment; buttress bays carry the rest.
 */
function widenTrays(lattice: StepLattice, words: readonly TrayWord[]): TrayWord[] {
	const trays = words.map((word) => word.slice()).reverse();
	for (const { frame, first, bays } of stepRuns(lattice)) {
		const cells = trays.flatMap((word) =>
			Array.from({ length: bays }, (_, bay) => trays[0][first + bay] - word[first + bay])
		);
		const foot = Math.max(...trays[0].slice(first, first + bays));
		const bearing = Math.min(frame.clearance, frame.reach) / 2 - foot * lattice.unit;
		const longest = balancedOverhang(cells, bearing / lattice.unit);
		for (let i = first; i < first + bays; i++) {
			const buttress = frame.circle
				? isBeat(i, bays, BUTTRESS_RHYTHM)
				: (i - first) % BUTTRESS_RHYTHM === Math.floor((bays % BUTTRESS_RHYTHM) / 2);
			carry(trays, i, longest, buttress);
		}
	}
	return trays;
}

/** Longest overhang in steps whose moments the bearing depth of a wall, in steps, still resists. */
function balancedOverhang(overhangs: readonly number[], bearing: number): number {
	const resisting = overhangs.length * Math.max(0, bearing) ** 2;
	let longest = Math.max(...overhangs);
	const overturning = () =>
		overhangs.reduce((sum, overhang) => sum + Math.min(longest, overhang) ** 2, 0);
	while (longest > 0 && overturning() * SAFETY > resisting) longest--;
	return longest;
}

/** Limits the overhang of one bay, or runs a buttress flush with its outermost tray to the ground. */
function carry(trays: number[][], bay: number, longest: number, buttress: boolean): void {
	const least = trays[0][bay] - longest;
	for (let group = trays.length - 1; group >= 0; group--) {
		const above = trays[group + 1]?.[bay] ?? Infinity;
		const step = Math.max(least, trays[group][bay]);
		trays[group][bay] = buttress ? Math.min(step, above) : step;
	}
}
