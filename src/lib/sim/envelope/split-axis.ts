/**
 * 1D axis splitter and declarative size-token parser (`number`, `'1fr'`, `'20%'`).
 * Adapted from city-reference `shape-split-axis.ts` with full input validation and scope budget.
 *
 * @source https://doc.arcgis.com/en/cityengine/latest/cga/cga-split.htm (CGA split; Müller et al. 2006)
 */

/** Declarative piece size: meters (`number`), flex share (`'1fr'`), or percent (`'20%'`). */
export type SizeToken = number | `${number}fr` | `${number}%`;

/** Parsed 1D size mode and numeric value. */
export interface ParsedSize {
	readonly mode: number;
	readonly value: number;
}

/** Output of the low-level 1D `splitAxis` solver. */
export interface SplitAxisResult {
	readonly offsets: Float64Array;
	readonly sizes: Float64Array;
	readonly partIndices: Uint32Array;
	readonly count: number;
}

/** Numeric mode constants matching `splitAxis`. */
export const MODE_ABS = 0;
export const MODE_REL = 1;
export const MODE_FLEX = 2;

const EPSILON = 1e-6;
const FR_PATTERN = /^(\d+(?:\.\d+)?)fr$/;
const PCT_PATTERN = /^(\d+(?:\.\d+)?)%$/;

interface SplitRun {
	readonly span: number;
	readonly modes: Uint8Array;
	readonly values: Float64Array;
	readonly clip: boolean;
	readonly maxPieces: number;
	readonly offsets: number[];
	readonly sizes: number[];
	readonly parts: number[];
}

/** Parses a declarative size token (`number`, `'1fr'`, `'20%'`) and throws RangeError if invalid. */
export function parseSizeToken(token: SizeToken, label: string): ParsedSize {
	if (typeof token === 'number') {
		if (!Number.isFinite(token) || token < 0) {
			throw new RangeError(`Size for '${label}' must be finite and non-negative, got ${token}`);
		}
		return { mode: MODE_ABS, value: token };
	}
	if (typeof token === 'string') return parseStringToken(token, label);
	throw new RangeError(
		`Invalid size token for '${label}': expected number, '<n>fr', or '<n>%', got '${String(token)}'`
	);
}

/** Cuts a 1D span into ordered pieces with absolute, relative, floating, and repeat modes. */
export function splitAxis(
	span: number,
	modes: Uint8Array,
	values: Float64Array,
	opts: { readonly repeat?: boolean; readonly clip?: boolean; readonly maxPieces?: number } = {}
): SplitAxisResult {
	const maxPieces = opts.maxPieces ?? Number.POSITIVE_INFINITY;
	validateSplitInputs(span, modes, values, maxPieces);
	if (span <= EPSILON || modes.length === 0) return emptySplit();

	let fixedSum = 0;
	let floatSum = 0;
	for (let i = 0; i < modes.length; i++) {
		if (modes[i] === MODE_ABS) fixedSum += values[i];
		else if (modes[i] === MODE_REL) fixedSum += values[i] * span;
		else floatSum += values[i];
	}

	const run: SplitRun = {
		span,
		modes,
		values,
		clip: opts.clip ?? true,
		maxPieces,
		offsets: [],
		sizes: [],
		parts: []
	};
	if (opts.repeat) return splitRepeated(run, fixedSum, floatSum);
	const floatScale = floatSum > EPSILON ? Math.max(0, span - fixedSum) / floatSum : 0;
	emitCycle(run, floatScale, 0);
	return packSplit(run);
}

function parseStringToken(token: string, label: string): ParsedSize {
	const frMatch = FR_PATTERN.exec(token);
	if (frMatch) {
		const weight = Number(frMatch[1]);
		if (weight <= 0) throw new RangeError(`Flex weight for '${label}' must be > 0, got '${token}'`);
		return { mode: MODE_FLEX, value: weight };
	}
	const pctMatch = PCT_PATTERN.exec(token);
	if (pctMatch) return { mode: MODE_REL, value: Number(pctMatch[1]) / 100 };
	throw new RangeError(
		`Invalid size token for '${label}': expected number, '<n>fr', or '<n>%', got '${token}'`
	);
}

function validateSplitInputs(
	span: number,
	modes: Uint8Array,
	values: Float64Array,
	maxPieces: number
): void {
	if (!Number.isFinite(span) || span < 0) {
		throw new RangeError(`splitAxis span must be finite and non-negative, got ${span}`);
	}
	if (Number.isNaN(maxPieces) || maxPieces < 0) {
		throw new RangeError(`splitAxis maxPieces must be non-negative, got ${maxPieces}`);
	}
	if (modes.length !== values.length) {
		throw new RangeError(`splitAxis modes (${modes.length}) and values (${values.length}) differ`);
	}
	for (let i = 0; i < modes.length; i++) {
		const mode = modes[i];
		if (mode !== MODE_ABS && mode !== MODE_REL && mode !== MODE_FLEX) {
			throw new RangeError(`splitAxis mode[${i}] must be 0, 1, or 2, got ${mode}`);
		}
		if (!Number.isFinite(values[i]) || values[i] < 0) {
			throw new RangeError(`splitAxis values[${i}] must be finite and non-negative`);
		}
	}
}

function splitRepeated(run: SplitRun, cycleFixed: number, cycleFloat: number): SplitAxisResult {
	if (cycleFixed + cycleFloat <= EPSILON) return emptySplit();
	if (cycleFloat > EPSILON) return splitRepeatedFlex(run, cycleFixed, cycleFloat);
	const fullCycles = Math.floor((run.span + EPSILON) / cycleFixed);
	assertBudget(fullCycles * countActivePieces(run, 0), run.maxPieces);
	let cursor = 0;
	const maxCycles = Math.ceil(run.span / cycleFixed) + 1;
	for (let r = 0; r < maxCycles; r++) {
		const next = emitCycle(run, 0, cursor);
		if (next <= cursor + EPSILON || next >= run.span - EPSILON) break;
		cursor = next;
	}
	return packSplit(run);
}

function splitRepeatedFlex(run: SplitRun, cycleFixed: number, cycleFloat: number): SplitAxisResult {
	let reps = Math.max(1, Math.round(run.span / (cycleFixed + cycleFloat)));
	if (cycleFixed > EPSILON && reps * cycleFixed > run.span + EPSILON) {
		reps = Math.max(1, Math.floor(run.span / cycleFixed));
	}
	const floatScale = Math.max(0, run.span - reps * cycleFixed) / (reps * cycleFloat);
	const guaranteed =
		floatScale > EPSILON ? reps : Math.min(reps, Math.floor((run.span + EPSILON) / cycleFixed));
	assertBudget(guaranteed * countActivePieces(run, floatScale), run.maxPieces);
	let cursor = 0;
	for (let r = 0; r < reps && cursor < run.span - EPSILON; r++) {
		cursor = emitCycle(run, floatScale, cursor);
	}
	return packSplit(run);
}

function emitCycle(run: SplitRun, floatScale: number, startCursor: number): number {
	let cursor = startCursor;
	for (let i = 0; i < run.modes.length; i++) {
		const available = run.span - cursor;
		if (available <= EPSILON) break;
		const desired = resolvePieceSize(run.span, run.modes[i], run.values[i], floatScale);
		if (desired <= EPSILON) continue;
		const emitted = emitPiece(run, cursor, desired, available, i);
		if (emitted < 0) return run.span;
		cursor += emitted;
	}
	return cursor;
}

function emitPiece(
	run: SplitRun,
	cursor: number,
	desired: number,
	available: number,
	partIndex: number
): number {
	if (desired > available + EPSILON) {
		if (run.clip) pushPiece(run, cursor, available, partIndex);
		return -1;
	}
	const emitted = Math.min(desired, available);
	pushPiece(run, cursor, emitted, partIndex);
	return emitted;
}

function pushPiece(run: SplitRun, offset: number, size: number, partIndex: number): void {
	assertBudget(run.offsets.length + 1, run.maxPieces);
	run.offsets.push(offset);
	run.sizes.push(size);
	run.parts.push(partIndex);
}

function countActivePieces(run: SplitRun, floatScale: number): number {
	let count = 0;
	for (let i = 0; i < run.modes.length; i++) {
		if (resolvePieceSize(run.span, run.modes[i], run.values[i], floatScale) > EPSILON) count++;
	}
	return count;
}

function assertBudget(count: number, maxPieces: number): void {
	if (count > maxPieces) {
		throw new RangeError(`splitAxis exceeded maxPieces (${maxPieces}); check repeat sizes`);
	}
}

function resolvePieceSize(span: number, mode: number, value: number, floatScale: number): number {
	if (mode === MODE_ABS) return value;
	if (mode === MODE_REL) return value * span;
	return value * floatScale;
}

function packSplit(run: Pick<SplitRun, 'offsets' | 'sizes' | 'parts'>): SplitAxisResult {
	return {
		offsets: Float64Array.from(run.offsets),
		sizes: Float64Array.from(run.sizes),
		partIndices: Uint32Array.from(run.parts),
		count: run.offsets.length
	};
}

function emptySplit(): SplitAxisResult {
	return packSplit({ offsets: [], sizes: [], parts: [] });
}
