/** Grows a labyrinth of stripes with the Gray–Scott reaction–diffusion model along a stress field. */

/** Raster of a wall whose diffusion follows one axis per cell. */
interface DiffusionField {
	readonly columns: number;
	readonly rows: number;
	/** Whether the first column follows the last one, as on a drum. */
	readonly periodic: boolean;
	/** Mean diffusion of U in squared cells per unit time. */
	readonly rate: number;
	/** Diffusion along the axis divided by the one across it; at most 3 keeps all weights positive. */
	readonly stretch: number;
	/** Direction of fast diffusion at a cell, in radians from the x axis. */
	readonly axis: (column: number, row: number) => number;
}

/** Neighbor cells and diffusion weights, `SLOTS` entries per cell; a closed border has the cell itself. */
interface DiffusionStencil {
	readonly neighbor: Int32Array;
	readonly weight: Float64Array;
}

/** Feed and kill rates of winding stripes that branch and fill the wall, both 1 per unit time. */
const FEED = 0.037;
const KILL = 0.06;
/** Diffusion of V divided by the one of U. */
const RATIO = 0.5;
/** Half of the eight neighbors; the other half mirrors them. */
const OFFSETS = [
	[1, 0],
	[0, 1],
	[1, 1],
	[1, -1]
] as const;
const SLOTS = 2 * OFFSETS.length;

/**
 * Runs the model from seeded spots.
 *
 * @param spots - Start cells of the substance V, as row-major cell numbers.
 * @returns Row-major concentration of V per cell.
 */
export function growStripes(
	field: DiffusionField,
	spots: readonly number[],
	steps: number
): Float64Array {
	const cells = field.columns * field.rows;
	const stencil = stressStencil(field);
	let state = new Float64Array(2 * cells);
	for (let cell = 0; cell < cells; cell++) state[2 * cell] = 1;
	for (const spot of spots) state.set([0.5, 0.35], 2 * spot);
	let next = new Float64Array(state.length);
	for (let step = 0; step < steps; step++) {
		stepGrayScott(state, stencil, next);
		[state, next] = [next, state];
	}
	return Float64Array.from({ length: cells }, (_, cell) => state[2 * cell + 1]);
}

/**
 * Advances interleaved concentrations of U and V by one forward Euler step of unit time.
 *
 * @source https://arxiv.org/abs/patt-sol/9304003 (Pearson 1993, equation 2 and forward Euler)
 * Adapted from city-reference/growth-step-gray-scott.ts.
 */
// deviation: writes into a given buffer, because a wall takes hundreds of steps.
function stepGrayScott(
	state: Float64Array,
	{ neighbor, weight }: DiffusionStencil,
	next: Float64Array
): void {
	for (let cell = 0, slot = 0; cell < state.length; cell += 2) {
		const u = state[cell];
		const v = state[cell + 1];
		let diffusionU = 0;
		let diffusionV = 0;
		for (const end = slot + SLOTS; slot < end; slot++) {
			const other = 2 * neighbor[slot];
			diffusionU += weight[slot] * (state[other] - u);
			diffusionV += weight[slot] * (state[other + 1] - v);
		}
		const reaction = u * v * v;
		next[cell] = u + diffusionU - reaction + FEED * (1 - u);
		next[cell + 1] = v + RATIO * diffusionV + reaction - (FEED + KILL) * v;
	}
}

/** Splits the diffusion tensor of every cell over its eight neighbors, with equal weights both ways. */
function stressStencil(field: DiffusionField): DiffusionStencil {
	const { columns, rows, periodic } = field;
	const cells = columns * rows;
	const neighbor = Int32Array.from({ length: cells * SLOTS }, (_, slot) =>
		Math.floor(slot / SLOTS)
	);
	const weight = new Float64Array(neighbor.length);
	const tensors = Array.from({ length: cells }, (_, cell) =>
		slotWeights(field, cell % columns, Math.floor(cell / columns))
	);
	for (let slot = 0; slot < neighbor.length; slot += 2) {
		const cell = Math.floor(slot / SLOTS);
		const offset = (slot % SLOTS) / 2;
		const column = (cell % columns) + OFFSETS[offset][0];
		const row = Math.floor(cell / columns) + OFFSETS[offset][1];
		if (row < 0 || row >= rows || (column >= columns && !periodic)) continue;
		const other = row * columns + (column % columns);
		neighbor[slot] = other;
		neighbor[other * SLOTS + 2 * offset + 1] = cell;
		const shared = (tensors[cell][offset] + tensors[other][offset]) / 2;
		weight[slot] = weight[other * SLOTS + 2 * offset + 1] = shared;
	}
	return { neighbor, weight };
}

/** Weights of the four `OFFSETS` for a tensor with the given axis, mean and stretch. */
function slotWeights({ rate, stretch, axis }: DiffusionField, column: number, row: number) {
	const spread = (rate * (stretch - 1)) / (stretch + 1);
	const angle = 2 * axis(column, row);
	const lean = spread * Math.cos(angle);
	const shear = spread * Math.sin(angle);
	const diagonal = Math.abs(shear);
	return [rate + lean - diagonal, rate - lean - diagonal, Math.max(0, shear), Math.max(0, -shear)];
}
