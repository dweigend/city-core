/** Hangs capsules on a recessed shaft and leaves loggias between them. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { fitsMesh } from '../core/brutalist-limits.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import {
	type StepCell,
	type StepLattice,
	type StepWall,
	stepLattice,
	stepRuns
} from '../core/step-lattice.ts';
import { solveSteps } from '../core/step-map.ts';
import { buildStepShell } from '../core/step-shell.ts';
import { hangCapsules, holdsCapsule } from './metabolist-capsules.ts';

/** Domain bits; a collapsed cell keeps exactly one of them. */
const FLUSH = 1;
/** Capsule in front of the wall. */
const POD = 2;
/** Loggia behind the wall. */
const VOID = 4;
const ANY = FLUSH | POD | VOID;

/** Bays and storey groups of one straight wall, or of a whole drum. */
interface CapsuleField {
	readonly bays: number;
	readonly rows: number;
	/** Whether the last bay neighbors the first one. */
	readonly closed: boolean;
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
 * and voids never meet in a mere diagonal edge.
 */
const ARCS: readonly Arc[] = [-1, 1].flatMap((side) => [
	{ bay: side, row: 0, pod: FLUSH, void: FLUSH },
	{ bay: side, row: -1, pod: ANY, void: ANY & ~VOID },
	{ bay: side, row: 1, pod: ANY, void: ANY & ~VOID },
	{ bay: 0, row: side, pod: side < 0 ? ANY & ~VOID : ANY, void: side > 0 ? ANY & ~POD : ANY }
]);

/** Inward step of each state; pods lie on the authored wall plane. */
const STEPS: Readonly<Record<number, number>> = { [POD]: 0, [FLUSH]: 1, [VOID]: 2 };
/** State of each inward step. */
const STATES = [POD, FLUSH, VOID] as const;
/** Window width as a share of the bay. */
const OPENINGS: Readonly<Record<number, number>> = { [POD]: 0.62, [FLUSH]: 0.42, [VOID]: 0.86 };

/**
 * Collapses every wall into pods, flush bays and voids over groups of `order` storeys. `solid` is
 * the share of flush bays; `cut: 0` leaves out the voids.
 */
export function buildMetabolist(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const { order, covered } = design;
	const lattice = stepLattice(tier, design, { steps: STEPS[VOID] }, drum);
	const states = stepRuns(lattice).map((run) =>
		collapseCapsules(capsuleField(lattice, run, design, tier.seed))
	);
	const state = ({ ring, wall, bay, row }: StepCell) => {
		const group = Math.floor(row / order);
		if (drum) return states[0][group * lattice.count + ring];
		return states[lattice.walls.indexOf(wall)][group * wall.bays + bay];
	};
	if (lod < 2) {
		const isCapsule = (cell: StepCell) => state(cell) === POD && holdsCapsule(lattice, cell);
		// A bay without room for a capsule projects as a part of the shaft.
		const law = (cell: StepCell) => STEPS[isCapsule(cell) ? FLUSH : state(cell)];
		const mesh = buildStepShell(tier, design, lod, {
			map: solveSteps(lattice, law, covered),
			opening: (cell) => (isCapsule(cell) ? 0 : OPENINGS[state(cell)]),
			dress: (build) => hangCapsules(build, isCapsule),
			whole: true
		});
		if (fitsMesh(mesh, design.limits)) return mesh;
	}
	// Distant or crowded walls join stacked capsules into one projecting bay.
	const map = solveSteps(lattice, (cell) => STEPS[state(cell)], covered);
	const opening = (cell: StepCell, step: number) => OPENINGS[drum ? STATES[step] : state(cell)];
	return buildStepShell(tier, design, lod, { map, opening });
}

/** Allows pods above the lowest group, and voids away from the corners, ground and crown. */
function capsuleField(
	{ walls, limits, levels }: StepLattice,
	{ frame, first, bays }: StepWall,
	{ order, solid, cut }: TierDesign,
	seed: number
): CapsuleField {
	const rows = Math.ceil((levels.length - 1) / order);
	const closed = frame.circle !== undefined;
	const corners = closed ? { start: false, end: false } : cornerSides(walls, first);
	const domain = (at: number, row: number) => {
		const last = at === bays - 1;
		if ((at === 0 && corners.start) || (last && corners.end)) return FLUSH;
		const inner = (closed || (at > 0 && !last)) && row > 0 && row < rows - 1;
		const hollow = cut > 0 && inner && limits[first + at] >= STEPS[VOID];
		return FLUSH | (row > 0 ? POD : 0) | (hollow ? VOID : 0);
	};
	return { bays, rows, closed, key: frame.key, seed, domain, flush: solid };
}

/** Whether a wall meets another free wall at its start and end; both then keep a flush corner. */
function cornerSides(walls: readonly StepWall[], first: number) {
	const index = walls.findIndex((wall) => wall.first === first);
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
	return draw < 0.75 ? POD : VOID;
}

function propagate(
	domains: Uint8Array,
	{ bays, rows, closed }: CapsuleField,
	[bay, row]: readonly [number, number],
	state: number
): void {
	if (state === FLUSH) return;
	for (const arc of ARCS) {
		const x = closed ? (bay + arc.bay + bays) % bays : bay + arc.bay;
		const y = row + arc.row;
		if (x < 0 || x >= bays || y < 0 || y >= rows) continue;
		domains[y * bays + x] &= state === POD ? arc.pod : arc.void;
	}
}
