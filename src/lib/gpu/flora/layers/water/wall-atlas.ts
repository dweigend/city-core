/** Packs moisture, runoff and sunlight of all walls into one filterable texture (A5). */

import { DataTexture, LinearFilter } from 'three/webgpu';
import type { SurfaceField } from '../../../../sim/flora/contracts/surface-field.ts';
import type { WallSurface } from '../../../../sim/flora/contracts/surfaces.ts';
import type {
	HydrologyPlan,
	SurfaceHydrology
} from '../../../../sim/flora/hydrology/hydrology-types.ts';
import { masonryMask } from '../../../../sim/flora/hydrology/masonry.ts';

/** Atlas widths to try, and the largest side, in texels. Every WebGL2 device supports them. */
const WIDTHS = [512, 1024, 2048, 4096] as const;
const MAX_SIDE = 4096;
/** Texels repeated around each field, so filtering never reads a neighbor. */
const BORDER = 1;

/** One wall and the place of its fields in the atlas. */
export interface AtlasTile {
	readonly wall: WallSurface;
	readonly water: SurfaceHydrology;
	/** First texel of the border. */
	readonly x: number;
	readonly y: number;
}

/** Arrangement of all walls. */
export interface WallAtlas {
	readonly tiles: readonly AtlasTile[];
	readonly width: number;
	readonly height: number;
}

/** Arranges the fields in wall order. Walls beyond the largest atlas are left out. */
export function arrangeWalls(
	walls: readonly WallSurface[],
	{ surfaces }: HydrologyPlan
): WallAtlas {
	const sources = walls.flatMap((wall) => {
		const water = surfaces.get(wall.key);
		if (!water) return [];
		const fits = paddedCols(water.moisture) <= MAX_SIDE && paddedRows(water.moisture) <= MAX_SIDE;
		return fits ? [{ wall, water }] : [];
	});
	const needed = Math.max(WIDTHS[0], ...sources.map(({ water }) => paddedCols(water.moisture)));
	const candidates = WIDTHS.filter((width) => width >= needed);
	const atlases = candidates.map((width) => packShelves(sources, width));
	const atlas = atlases.find(({ height }) => height <= MAX_SIDE) ?? atlases[atlases.length - 1];
	const tiles = atlas.tiles.filter(({ water, y }) => y + paddedRows(water.moisture) <= MAX_SIDE);
	return { ...atlas, tiles, height: Math.min(atlas.height, MAX_SIDE) };
}

/** Atlas coordinates in [0, 1] of a wall point in local meters. */
export function atlasPoint(
	{ width, height }: WallAtlas,
	{ wall, water, x, y }: AtlasTile,
	u: number,
	v: number
): readonly [number, number] {
	const { cols, rows } = water.moisture;
	return [
		(x + BORDER + (u / wall.width) * cols) / width,
		(y + BORDER + (v / wall.height) * rows) / height
	];
}

/** Paints `(moisture, runoff, sunlight, 1)`. The caller disposes the texture. */
export function paintAtlas({ tiles, width, height }: WallAtlas): DataTexture {
	const data = new Uint8Array(width * height * 4).fill(255);
	for (const { wall, water, x, y } of tiles) {
		const mask = masonryMask(wall).data;
		const { moisture, runoff, sunlight } = water;
		const channels = [moisture, runoff, sunlight].map((field) => fillOpenings(field, mask));
		const { cols, rows } = moisture;
		const stride = cols + BORDER * 2;
		for (let i = 0; i < stride * (rows + BORDER * 2); i++) {
			const row = Math.floor(i / stride);
			const from = innerTexel(row, rows) * cols + innerTexel(i % stride, cols);
			const to = ((y + row) * width + x + (i % stride)) * 4;
			data.set(
				channels.map((channel) => Math.round(255 * Math.min(1, channel[from]))),
				to
			);
		}
	}
	const texture = new DataTexture(data, width, height);
	texture.magFilter = LinearFilter;
	texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

function packShelves(sources: readonly Omit<AtlasTile, 'x' | 'y'>[], width: number): WallAtlas {
	let [x, y, shelf] = [0, 0, 0];
	const tiles = sources.map((source): AtlasTile => {
		const cols = paddedCols(source.water.moisture);
		if (x + cols > width) [x, y, shelf] = [0, y + shelf, 0];
		const tile = { ...source, x, y };
		x += cols;
		shelf = Math.max(shelf, paddedRows(source.water.moisture));
		return tile;
	});
	return { tiles, width, height: Math.max(1, y + shelf) };
}

function paddedCols({ cols }: SurfaceField): number {
	return cols + BORDER * 2;
}

function paddedRows({ rows }: SurfaceField): number {
	return rows + BORDER * 2;
}

function innerTexel(position: number, count: number): number {
	return Math.min(count - 1, Math.max(0, position - BORDER));
}

/**
 * Continues the values of the masonry into the openings, ring by ring. Filtering at a window edge
 * then reads stone on both sides and leaves no halo.
 */
function fillOpenings({ cols, data }: SurfaceField, mask: Float32Array): Float32Array {
	const filled = Float32Array.from(data);
	const known = Uint8Array.from(mask);
	let open = [...known.keys()].filter((i) => known[i] === 0);
	while (open.length > 0) {
		const ring = open.flatMap((cell) => {
			const near = neighbors(cell, cols, data.length).filter((i) => known[i] === 1);
			const sum = near.reduce((total, i) => total + filled[i], 0);
			return near.length > 0 ? [{ cell, value: sum / near.length }] : [];
		});
		// A wall without any masonry has nothing to continue.
		if (ring.length === 0) break;
		for (const { cell, value } of ring) {
			filled[cell] = value;
			known[cell] = 1;
		}
		open = open.filter((cell) => known[cell] === 0);
	}
	return filled;
}

function neighbors(cell: number, cols: number, count: number): number[] {
	const column = cell % cols;
	return [
		column > 0 ? cell - 1 : -1,
		column + 1 < cols ? cell + 1 : -1,
		cell - cols,
		cell + cols < count ? cell + cols : -1
	].filter((i) => i >= 0);
}
