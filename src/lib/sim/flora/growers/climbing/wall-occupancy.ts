/** Coarse grid of grown vines that steers later ones toward free masonry. */

import { clamp } from 'three/src/math/MathUtils.js';
import type { Vec2 } from '../../../ports.ts';

const CELL_SIZE = 0.55;

/** Vine density per cell of one wall. */
export class WallOccupancy {
	private readonly cols: number;
	private readonly rows: number;
	private readonly cells: Float32Array;

	/** Creates an empty grid for a wall in meters. */
	constructor(width: number, height: number) {
		this.cols = Math.max(2, Math.ceil(width / CELL_SIZE));
		this.rows = Math.max(2, Math.ceil(height / CELL_SIZE));
		this.cells = new Float32Array(this.cols * this.rows);
	}

	/** Records a vine at a wall point. */
	stamp(u: number, v: number, weight: number): void {
		this.cells[this.cellAt(u, v)] += weight;
	}

	/** Push in [0, 1] toward less crowded masonry. */
	repulsion(u: number, v: number): Vec2 {
		const du = this.densityAt(u + CELL_SIZE, v) - this.densityAt(u - CELL_SIZE, v);
		const dv = this.densityAt(u, v + CELL_SIZE) - this.densityAt(u, v - CELL_SIZE);
		const slope = Math.hypot(du, dv);
		if (slope < 1e-4) return [0, 0];
		const strength = Math.min(1, slope * 0.28);
		return [(-du / slope) * strength, (-dv / slope) * strength];
	}

	private densityAt(u: number, v: number): number {
		return this.cells[this.cellAt(u, v)];
	}

	private cellAt(u: number, v: number): number {
		const col = clamp(Math.floor(u / CELL_SIZE), 0, this.cols - 1);
		const row = clamp(Math.floor(v / CELL_SIZE), 0, this.rows - 1);
		return row * this.cols + col;
	}
}
