/** Samples the terrain draw's live RG32F textures. TerrainTiles owns upload and disposal (A8). */

import { ivec2, select, textureLoad, vec2 } from 'three/tsl';
import type * as THREE from 'three/webgpu';
import { halo, type TerrainHorizon, tileCells } from './terrain-horizon.ts';
import type { TileWindow } from './terrain-window.ts';

type Coordinate = THREE.Node<'vec2'>;

interface DrapeSample {
	/** Ground in x and water table in y, in meters. */
	readonly heights: Coordinate;
	/** Ground rise per meter along world X and Z on the sampled triangle. */
	readonly gradient: Coordinate;
}

/** Interpolates on the same u + v = 1 triangle split as the terrain draw and CPU queries. */
export function sampleDrape(window: TileWindow, point: Coordinate): DrapeSample {
	const { spacing, view } = window;
	const address = point.div(spacing);
	const cell = view ? address.floor() : finiteCell(address, window.cells);
	const weight = address.sub(cell);
	// The second triangle is the first one reflected about the opposite cell corner.
	const reversed = weight.x.add(weight.y).greaterThan(1);
	const apex = cell.add(select(reversed, 1, 0));
	const step = select(reversed, -1, 1);
	const read = view ? pageReader(view.pool, cell) : finiteReader(window.texture, window.cells);
	const base = read(apex);
	const alongX = read(apex.add(vec2(step, 0))).sub(base);
	const alongZ = read(apex.add(vec2(0, step))).sub(base);
	const local = select(reversed, weight.oneMinus(), weight);
	const heights = base.add(alongX.mul(local.x)).add(alongZ.mul(local.y));
	const gradient = vec2(alongX.x, alongZ.x).mul(step).div(spacing);
	return { heights, gradient };
}

/** The positive edge belongs to the last cell, including its endpoint at weight one. */
function finiteCell(address: Coordinate, cells: number): Coordinate {
	const radius = cells / 2;
	return address.floor().clamp(-radius, radius - 1);
}

function finiteReader(texture: THREE.DataTexture, cells: number) {
	return (vertex: Coordinate) => textureLoad(texture, ivec2(vertex.add(cells / 2)), 0).rg;
}

/** Match the pool's signed tile wrap. All three corners read the same resident page. */
function pageReader(pool: TerrainHorizon, cell: Coordinate) {
	const tile = cell.div(tileCells).floor();
	const slot = tile.sub(tile.div(pool.width).floor().mul(pool.width));
	const page = slot.x.add(slot.y.mul(pool.width)).toInt();
	const origin = tile.mul(tileCells).sub(halo);
	return (vertex: Coordinate) =>
		textureLoad(pool.texture, ivec2(vertex.sub(origin)), 0).depth(page).rg;
}
