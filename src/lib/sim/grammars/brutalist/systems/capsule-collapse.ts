/** Collapses each bay and storey group of a wall to a flush wall, a pod or a void. */

import { hashSeed } from '../../../seeded-random.ts';

/** Domain bits; a collapsed cell keeps exactly one of them. */
export const FLUSH = 1;
/** Capsule in front of the wall. */
export const POD = 2;
/** Loggia behind the wall. */
export const VOID = 4;
const ANY = FLUSH | POD | VOID;

/** Bays and storey groups of one wall. */
export interface CapsuleField {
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

/**
 * Collapses the cells in seeded order and removes incompatible states from their neighbors. `FLUSH`
 * suits every neighbor, so no domain runs empty, one pass keeps all arcs consistent and nothing has
 * to be undone. Every draw hangs on `key/bay/row`.
 *
 * @returns One state per cell in rows from the lowest group up.
 */
export function collapseCapsules(field: CapsuleField): Uint8Array {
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
