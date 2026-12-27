/** Plugs capsules into a flush frame and leaves loggias between them. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { type StepCell, type StepWall, stepLattice } from '../core/step-lattice.ts';
import { solveSteps } from '../core/step-map.ts';
import { buildStepShell } from '../core/step-shell.ts';

/** Domain bits; a collapsed cell keeps exactly one of them. */
const FLUSH = 1;
/** Capsule in front of the wall. */
const POD = 2;
/** Loggia behind the wall. */
const VOID = 4;
const ANY = FLUSH | POD | VOID;

/** Bays and storey groups of one wall. */
interface CapsuleField {
	readonly bays: number;
	readonly rows: number;
	/** Stable wall key (A6). */
	readonly key: string;
	readonly seed: number;
	/** States that a cell may take at all; `FLUSH` always belongs to them. */
	readonly domain: (bay: number, row: number) => number;
	/** Probability of a flush cell where others are possible. */
	readonly flush: number;
}

interface Arc {
	readonly bay: number;
	readonly row: number;
	/** States that a neighbor in this direction keeps beside a pod and beside a void. */
	readonly pod: number;
	readonly void: number;
}

/**
 * Compatible neighbors. Bearing strips stand on both sides of a void, a pod never hangs over one,
 * and equal states never meet in a mere diagonal edge.
 */
const ARCS: readonly Arc[] = [-1, 1].flatMap((side) => [
	{ bay: side, row: 0, pod: FLUSH, void: FLUSH },
	{ bay: side, row: -1, pod: ANY & ~POD, void: ANY & ~VOID },
	{ bay: side, row: 1, pod: ANY & ~POD, void: ANY & ~VOID },
	{ bay: 0, row: side, pod: side < 0 ? ANY & ~VOID : ANY, void: side > 0 ? ANY & ~POD : ANY }
]);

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
	const { order, solid, cut, covered } = design;
	const lattice = stepLattice(tier, design, { steps: STEPS[VOID] });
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

/**
 * Collapses the cells in seeded order and removes incompatible states from their neighbors. `FLUSH`
 * suits every neighbor, so no domain runs empty, one pass keeps all arcs consistent and nothing has
 * to be undone. Every draw hangs on `key/bay/row`.
 *
 * @returns One state per cell in rows from the lowest group up.
 */
function collapseCapsules(field: CapsuleField): Uint8Array {
	const { bays, rows, key, seed, domain, flush } = field;
	const place = (cell: number) => [cell % bays, Math.floor(cell / bays)] as const;
	const draw = (kind: string, cell: number) => {
		const [bay, row] = place(cell);
		return hashSeed(seed, kind, `${key}/${bay}/${row}`) / 2 ** 32;
	};
	const cells = Array.from({ length: bays * rows }, (_, cell) => cell);
	const domains = Uint8Array.from(cells, (cell) => FLUSH | domain(...place(cell)));
	const ranks = cells.map((cell) => draw('capsule-order', cell));
	for (const cell of cells.sort((a, b) => ranks[a] - ranks[b] || a - b)) {
		const free = domains[cell] & ~FLUSH;
		const open = free !== 0 && draw('capsule', cell) >= flush;
		domains[cell] = open ? pick(free, draw('capsule-state', cell)) : FLUSH;
		propagate(domains, field, place(cell), domains[cell]);
	}
	return domains;
}

function pick(states: number, draw: number): number {
	if (states !== (POD | VOID)) return states;
	return draw < 0.6 ? POD : VOID;
}

function propagate(
	domains: Uint8Array,
	{ bays, rows }: CapsuleField,
	[bay, row]: readonly [number, number],
	state: number
): void {
	if (state === FLUSH) return;
	for (const arc of ARCS) {
		const x = bay + arc.bay;
		const y = row + arc.row;
		if (x < 0 || x >= bays || y < 0 || y >= rows) continue;
		domains[y * bays + x] &= state === POD ? arc.pod : arc.void;
	}
}
