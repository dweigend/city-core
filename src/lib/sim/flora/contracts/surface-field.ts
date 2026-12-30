/** Scalar raster over the local `(u, v)` frame of one surface (A9). */

import { clamp, lerp } from 'three/src/math/MathUtils.js';

/** Row-major scalar samples at cell centers, matching exposure, runoff and the GPU wall atlas. */
export interface SurfaceField {
	readonly surfaceKey: string;
	readonly cols: number;
	readonly rows: number;
	readonly cellSize: number;
	readonly width: number;
	readonly height: number;
	readonly data: Float32Array;
}

/** Creates a zero-filled raster with at least two samples per axis. */
export function createSurfaceField(
	surfaceKey: string,
	width: number,
	height: number,
	cellSize: number
): SurfaceField {
	if (!(width > 0) || !(height > 0) || !(cellSize > 0)) {
		throw new RangeError('A surface field needs a positive width, height and cell size');
	}
	const cols = Math.max(2, Math.ceil(width / cellSize));
	const rows = Math.max(2, Math.ceil(height / cellSize));
	const data = new Float32Array(cols * rows);
	return { surfaceKey, cols, rows, cellSize, width, height, data };
}

/** Samples a field bilinearly at local meters, clamped to the outer cell centers. */
export function sampleField(field: SurfaceField, u: number, v: number): number {
	const { cols, rows, data } = field;
	const x = clamp((u / field.width) * cols - 0.5, 0, cols - 1);
	const y = clamp((v / field.height) * rows - 0.5, 0, rows - 1);
	const col = Math.floor(x);
	const row = Math.floor(y);
	const right = Math.min(cols - 1, col + 1);
	const low = row * cols;
	const high = Math.min(rows - 1, row + 1) * cols;
	return lerp(
		lerp(data[low + col], data[low + right], x - col),
		lerp(data[high + col], data[high + right], x - col),
		y - row
	);
}

/** Mean of all samples. */
export function meanField({ data }: SurfaceField): number {
	let sum = 0;
	for (const value of data) sum += value;
	return sum / data.length;
}
