/**
 * Discrete bay-packing heuristic adapted from city-reference `shape-divide-facade-into-bays.ts`.
 * Uses `rng` from `city-core` for deterministic shuffling (A6, B4) and keeps full input validation.
 *
 * @source https://github.com/Syomus/ProceduralToolkit/blob/master/Samples/Buildings/Runtime/ProceduralFacadePlanner.cs#L208-L233 (MIT)
 */

import { rng } from '../seeded-random.ts';

/** Result of `divideFacadeIntoBays`. */
export interface DivideFacadeResult {
	/** Placed indices into the input `panelWidths` array. */
	readonly bayIndices: Uint32Array;
	/** Width of each placed bay in meters. */
	readonly bayWidths: Float64Array;
	/** Leftover width `facadeWidth - sum(bayWidths)` in meters. */
	readonly remainder: number;
}

/** Options for `divideFacadeIntoBays`. */
export interface DivideFacadeOptions {
	readonly seed?: number;
	readonly shuffle?: boolean;
}

const EPSILON = 1e-6;

/** Packs `facadeWidth` with discrete positive panel widths and shuffles deterministically. */
export function divideFacadeIntoBays(
	facadeWidth: number,
	panelWidths: Float64Array,
	opts: DivideFacadeOptions = {}
): DivideFacadeResult {
	validateInputs(facadeWidth, panelWidths, opts.seed ?? 1);
	if (panelWidths.length === 0 || facadeWidth <= EPSILON) {
		return {
			bayIndices: new Uint32Array(0),
			bayWidths: new Float64Array(0),
			remainder: facadeWidth
		};
	}

	const order = Array.from({ length: panelWidths.length }, (_, i) => i).sort(
		(a, b) => panelWidths[b] - panelWidths[a] || a - b
	);
	const sortedOrder = Uint32Array.from(order);
	const counts = solveKnapsack(
		panelWidths,
		sortedOrder,
		facadeWidth,
		new Uint32Array(panelWidths.length),
		0
	);

	const { indices, used } = expandCounts(sortedOrder, counts, panelWidths);
	const bayIndices = Uint32Array.from(indices);
	if ((opts.shuffle ?? true) && bayIndices.length > 1) {
		shuffleDeterministic(bayIndices, opts.seed ?? 1);
	}
	const bayWidths = Float64Array.from(bayIndices, (index) => panelWidths[index]);
	return { bayIndices, bayWidths, remainder: Math.max(0, facadeWidth - used) };
}

function expandCounts(
	sortedOrder: Uint32Array,
	counts: Uint32Array,
	panelWidths: Float64Array
): { indices: number[]; used: number } {
	const indices: number[] = [];
	let used = 0;
	for (const panelIndex of sortedOrder) {
		const count = counts[panelIndex];
		for (let i = 0; i < count; i++) indices.push(panelIndex);
		used += count * panelWidths[panelIndex];
	}
	return { indices, used };
}

function validateInputs(facadeWidth: number, panelWidths: Float64Array, seed: number): void {
	if (!Number.isFinite(facadeWidth) || facadeWidth < 0) {
		throw new RangeError(
			`divideFacadeIntoBays facadeWidth must be finite and non-negative, got ${facadeWidth}`
		);
	}
	if (!Number.isFinite(seed)) {
		throw new RangeError(`divideFacadeIntoBays seed must be finite, got ${seed}`);
	}
	for (let i = 0; i < panelWidths.length; i++) {
		if (!Number.isFinite(panelWidths[i]) || panelWidths[i] <= 0) {
			throw new RangeError(
				`divideFacadeIntoBays panelWidths[${i}] must be finite and positive, got ${panelWidths[i]}`
			);
		}
	}
}

function solveKnapsack(
	panelWidths: Float64Array,
	sortedOrder: Uint32Array,
	initialRemainder: number,
	counts: Uint32Array,
	startIndex: number
): Uint32Array {
	const smallestIndex = sortedOrder[sortedOrder.length - 1];
	let remainder = initialRemainder;
	if (remainder + EPSILON < panelWidths[smallestIndex]) return counts;

	remainder = fillGreedy(panelWidths, sortedOrder, counts, startIndex, remainder);
	if (remainder <= EPSILON) return counts;

	const backtrack = stepBacktrack(panelWidths, sortedOrder, counts, smallestIndex, remainder);
	if (!backtrack) return counts;
	const candidate = solveKnapsack(
		panelWidths,
		sortedOrder,
		backtrack.remainder,
		backtrack.repacked,
		backtrack.nextStart
	);
	return totalWeight(panelWidths, candidate) > totalWeight(panelWidths, counts) + EPSILON
		? candidate
		: counts;
}

function fillGreedy(
	panelWidths: Float64Array,
	sortedOrder: Uint32Array,
	counts: Uint32Array,
	startIndex: number,
	initialRemainder: number
): number {
	let remainder = initialRemainder;
	for (let i = startIndex; i < sortedOrder.length; i++) {
		const panelIndex = sortedOrder[i];
		const width = panelWidths[panelIndex];
		const fit = Math.floor((remainder + EPSILON) / width);
		if (fit <= 0) continue;
		counts[panelIndex] += fit;
		remainder = Math.max(0, remainder - fit * width);
	}
	return remainder;
}

function stepBacktrack(
	panelWidths: Float64Array,
	sortedOrder: Uint32Array,
	counts: Uint32Array,
	smallestIndex: number,
	remainder: number
): { repacked: Uint32Array; remainder: number; nextStart: number } | null {
	const repacked = counts.slice();
	for (let i = 0; i < sortedOrder.length; i++) {
		const panelIndex = sortedOrder[i];
		if (repacked[panelIndex] === 0) continue;
		if (panelIndex === smallestIndex) return null;
		repacked[panelIndex] -= 1;
		return { repacked, remainder: remainder + panelWidths[panelIndex], nextStart: i + 1 };
	}
	return null;
}

function totalWeight(panelWidths: Float64Array, counts: Uint32Array): number {
	let sum = 0;
	for (let i = 0; i < counts.length; i++) sum += panelWidths[i] * counts[i];
	return sum;
}

function shuffleDeterministic(values: Uint32Array, seed: number): void {
	const next = rng(seed);
	for (let i = values.length - 1; i > 0; i--) {
		const swapIndex = Math.floor(next() * (i + 1));
		const temp = values[i];
		values[i] = values[swapIndex];
		values[swapIndex] = temp;
	}
}
