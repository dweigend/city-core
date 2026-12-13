/** Reads ground and water under grid vertices from the terrain's RG32F lattice, on its triangles. */

import { ivec2, select, textureLoad, vec2 } from 'three/tsl';
import type * as THREE from 'three/webgpu';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import { heightTexture, type TileWindow } from './terrain-window.ts';

export interface DrapeSample {
	/** Ground in x and water table in y, in meters. */
	readonly heights: THREE.Node<'vec2'>;
	/** Ground rise per meter along world X and Z on the sampled triangle. */
	readonly gradient: THREE.Node<'vec2'>;
}

/** Shares the finite crop's texture. A streaming window gets one owned copy at pool spacing. */
export class GridDrape {
	private readonly texture: THREE.DataTexture;
	private readonly cells: number;
	private readonly spacing: number;

	/** Allocates only in horizon mode, where the tiles hold pooled array layers instead. */
	constructor(
		readonly window: TileWindow,
		lattice: TerrainSurface
	) {
		this.texture = window.view ? heightTexture(lattice) : window.texture;
		this.cells = lattice.cells;
		this.spacing = lattice.spacing;
	}

	/** True while the texture still matches the window layout, lattice dimensions and pitch. */
	fits(window: TileWindow, lattice: TerrainSurface): boolean {
		return (
			window === this.window && lattice.cells === this.cells && lattice.spacing === this.spacing
		);
	}

	/** A8 heights upload in place. The finite crop's texture is refreshed by its tiles. */
	update(lattice: TerrainSurface): void {
		if (!this.window.view) return;
		this.texture.image.data = lattice.pack();
		this.texture.needsUpdate = true;
	}

	/** Interpolates on the same u + v = 1 triangle split as the terrain draw and CPU queries. */
	sample(point: THREE.Node<'vec2'>): DrapeSample {
		const radius = this.cells / 2;
		const address = point.div(this.spacing);
		const cell = address.floor().clamp(-radius, radius - 1);
		const weight = address.sub(cell);
		// The second triangle is the first one reflected about the opposite cell corner.
		const reversed = weight.x.add(weight.y).greaterThan(1);
		const apex = cell.add(radius).add(select(reversed, 1, 0));
		const step = select(reversed, -1, 1);
		const read = (column: THREE.Node<'float'> | number, row: THREE.Node<'float'> | number) =>
			textureLoad(this.texture, ivec2(apex.add(vec2(column, row))), 0).rg;
		const base = read(0, 0);
		const alongX = read(step, 0).sub(base);
		const alongZ = read(0, step).sub(base);
		const local = select(reversed, weight.oneMinus(), weight);
		const heights = base.add(alongX.mul(local.x)).add(alongZ.mul(local.y));
		const gradient = vec2(alongX.x, alongZ.x).mul(step).div(this.spacing);
		return { heights, gradient };
	}

	/** Releases the owned copy. A shared texture stays with its tiles. Safe to repeat. */
	dispose(): void {
		if (this.window.view) this.texture.dispose();
	}
}
