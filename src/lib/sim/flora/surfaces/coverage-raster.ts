/** Projects triangles onto a surface raster and reads the covered area back as rectangles. */

import type { Vec2 } from '../../ports.ts';
import type { SurfaceRect } from '../contracts/surfaces.ts';

/** Bounding box of a connected area counts as its shape from this filled share on. */
const RECT_FILL = 0.6;
/** Rectangles that are thinner in meters are slits and count as solid. */
const MIN_SIDE = 0.15;

/** Binary coverage of a rectangular surface in local meters. */
export class CoverageRaster {
	private readonly cols: number;
	private readonly rows: number;
	private readonly cells: Uint8Array;

	/** Creates an empty raster with square cells of about `cellSize` meters. */
	constructor(
		private readonly width: number,
		private readonly height: number,
		cellSize: number
	) {
		this.cols = Math.max(1, Math.round(width / cellSize));
		this.rows = Math.max(1, Math.round(height / cellSize));
		this.cells = new Uint8Array(this.cols * this.rows);
	}

	/** Marks all cells whose center lies inside a triangle. */
	addTriangle(a: Vec2, b: Vec2, c: Vec2): void {
		const area = cross(a, b, c[0], c[1]);
		if (Math.abs(area) < 1e-6) return;
		const [first, last] = this.cellSpan([a[0], b[0], c[0]], this.width, this.cols);
		const [low, high] = this.cellSpan([a[1], b[1], c[1]], this.height, this.rows);
		const columns = last - first + 1;
		for (let i = 0; i < columns * (high - low + 1); i++) {
			const col = first + (i % columns);
			const row = low + Math.floor(i / columns);
			const x = ((col + 0.5) / this.cols) * this.width;
			const y = ((row + 0.5) / this.rows) * this.height;
			if (isInside(a, b, c, x, y, Math.sign(area))) this.cells[row * this.cols + col] = 1;
		}
	}

	/** Covered share in [0, 1] of the area inside a border of `margin` meters. */
	coveredShare(margin: number): number {
		const [first, last] = this.innerSpan(margin, this.width, this.cols);
		const [low, high] = this.innerSpan(margin, this.height, this.rows);
		let covered = 0;
		for (let row = low; row < high; row++) {
			for (let col = first; col < last; col++) covered += this.cells[row * this.cols + col];
		}
		return covered / Math.max(1, (last - first) * (high - low));
	}

	/** Rectangles around all covered areas, with gaps of one cell closed. */
	rects(): SurfaceRect[] {
		const open = this.dilated();
		const rects: SurfaceRect[] = [];
		for (let i = 0; i < open.length; i++) {
			if (open[i]) rects.push(...this.shapeOf(this.takeArea(open, i)));
		}
		return rects.filter(({ u0, v0, u1, v1 }) => Math.min(u1 - u0, v1 - v0) >= MIN_SIDE);
	}

	private shapeOf(area: readonly number[]): SurfaceRect[] {
		const covered = area.filter((cell) => this.cells[cell]);
		const bounds = this.boundsOf(covered);
		if (covered.length >= this.sizeOf(bounds) * RECT_FILL) return [this.toMeters(bounds)];
		return this.splitArea(new Set(covered)).map((rect) => this.toMeters(rect));
	}

	/** Cuts an irregular area into row runs that grow upward while they stay covered. */
	private splitArea(left: Set<number>): SurfaceRect[] {
		const rects: SurfaceRect[] = [];
		for (const start of left) {
			const u0 = start % this.cols;
			const v0 = Math.floor(start / this.cols);
			let u1 = u0 + 1;
			while (u1 < this.cols && left.has(v0 * this.cols + u1)) u1++;
			let v1 = v0 + 1;
			while (this.isRowCovered(left, u0, u1, v1)) v1++;
			const rect = { u0, v0, u1, v1 };
			for (const cell of this.cellsOf(rect)) left.delete(cell);
			rects.push(rect);
		}
		return rects;
	}

	private isRowCovered(cells: ReadonlySet<number>, u0: number, u1: number, row: number): boolean {
		for (let col = u0; col < u1; col++) {
			if (!cells.has(row * this.cols + col)) return false;
		}
		return true;
	}

	private cellsOf({ u0, v0, u1, v1 }: SurfaceRect): number[] {
		const width = u1 - u0;
		return Array.from(
			{ length: width * (v1 - v0) },
			(_, i) => (v0 + Math.floor(i / width)) * this.cols + u0 + (i % width)
		);
	}

	/** Removes the connected area around a cell from the mask and returns its cells. */
	private takeArea(open: Uint8Array, start: number): number[] {
		const area = [start];
		open[start] = 0;
		for (let i = 0; i < area.length; i++) this.takeNeighbors(open, area, area[i]);
		return area;
	}

	private takeNeighbors(open: Uint8Array, area: number[], cell: number): void {
		for (const next of this.neighbors(cell)) {
			if (!open[next]) continue;
			open[next] = 0;
			area.push(next);
		}
	}

	private neighbors(cell: number): number[] {
		const col = cell % this.cols;
		return [
			col > 0 ? cell - 1 : cell,
			col + 1 < this.cols ? cell + 1 : cell,
			cell >= this.cols ? cell - this.cols : cell,
			cell + this.cols < this.cells.length ? cell + this.cols : cell
		];
	}

	private dilated(): Uint8Array {
		const wide = Uint8Array.from(this.cells);
		for (let cell = 0; cell < this.cells.length; cell++) {
			if (!this.cells[cell]) continue;
			for (const next of this.neighbors(cell)) wide[next] = 1;
		}
		return wide;
	}

	private boundsOf(cells: readonly number[]): SurfaceRect {
		const bounds = { u0: this.cols, v0: this.rows, u1: 0, v1: 0 };
		for (const cell of cells) {
			const col = cell % this.cols;
			const row = Math.floor(cell / this.cols);
			bounds.u0 = Math.min(bounds.u0, col);
			bounds.u1 = Math.max(bounds.u1, col + 1);
			bounds.v0 = Math.min(bounds.v0, row);
			bounds.v1 = Math.max(bounds.v1, row + 1);
		}
		return bounds;
	}

	private sizeOf({ u0, v0, u1, v1 }: SurfaceRect): number {
		return (u1 - u0) * (v1 - v0);
	}

	private toMeters({ u0, v0, u1, v1 }: SurfaceRect): SurfaceRect {
		const du = this.width / this.cols;
		const dv = this.height / this.rows;
		return { u0: u0 * du, v0: v0 * dv, u1: u1 * du, v1: v1 * dv };
	}

	private cellSpan(values: readonly number[], size: number, count: number): Vec2 {
		const low = Math.floor((Math.min(...values) / size) * count);
		const high = Math.floor((Math.max(...values) / size) * count);
		return [Math.max(0, low), Math.min(count - 1, high)];
	}

	private innerSpan(margin: number, size: number, count: number): Vec2 {
		const border = Math.min(Math.ceil((margin / size) * count), Math.floor((count - 1) / 2));
		return [border, count - border];
	}
}

function isInside(a: Vec2, b: Vec2, c: Vec2, x: number, y: number, side: number): boolean {
	return (
		cross(a, b, x, y) * side >= 0 && cross(b, c, x, y) * side >= 0 && cross(c, a, x, y) * side >= 0
	);
}

function cross([ax, ay]: Vec2, [bx, by]: Vec2, x: number, y: number): number {
	return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}
