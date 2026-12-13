/** Binds one CPU surface to tiled ground and water draws sharing a single elevation texture. */

import {
	instanceIndex,
	ivec2,
	textureLoad,
	uniform,
	varying,
	vec2,
	vec3,
	vertexIndex
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import { groundTint, waterTint, wireTint } from './terrain-material.ts';

interface TerrainTiles {
	/** Reference used to skip identical uploads on unrelated scene changes. */
	readonly surface: TerrainSurface;
	/** Uploads a compatible surface in place. Returns false when layout or wetness changed. */
	update(nextSurface: TerrainSurface): boolean;
	/** Removes both draws and releases all shared allocations exactly once. */
	dispose(): void;
}

/** Tile width in cells, contour opacity and triangle overlay at startup. */
const defaults = { tileCells: 32, contours: 0.55, wireframe: false } as const;

/** Renderer-owned live uniforms. Changes never invalidate CPU terrain or tile resources. */
export class TerrainStyle {
	private readonly opacity = uniform(defaults.contours);
	private readonly overlay = uniform(Number(defaults.wireframe));

	/** Contour opacity from transparent to opaque. */
	get contours(): number {
		return this.opacity.value;
	}
	set contours(value: number) {
		if (!(value >= 0 && value <= 1)) throw new RangeError('contours must be in [0, 1]');
		this.opacity.value = value;
	}

	/** Visibility of the triangulation on both layers. */
	get wireframe(): boolean {
		return Boolean(this.overlay.value);
	}
	set wireframe(visible: boolean) {
		this.overlay.value = Number(visible);
	}

	/** @internal Creates the two draws only when a new surface becomes active. */
	attach(scene: THREE.Scene, surface: TerrainSurface): TerrainTiles {
		const { tileCells } = defaults;
		const geometry = new THREE.PlaneGeometry(tileCells, tileCells, tileCells, tileCells);
		const texture = elevationTexture(surface);
		const { address, point, heights, inside, tiles } = tileNodes(surface, texture);
		const depth = varying(heights.y.sub(heights.x));
		const land = groundTint(varying(heights.x), depth, surface.wet, this.opacity);
		const mesh = (height: THREE.Node<'float'>, tint: THREE.Node<'vec3'>) => {
			const material = new THREE.MeshBasicNodeMaterial({ fog: false, toneMapped: false });
			material.positionNode = vec3(point.x, height, point.y);
			material.colorNode = wireTint(tint, varying(address), this.overlay);
			const layer = new THREE.Mesh(geometry, material);
			layer.count = tiles * tiles;
			// Instance placement and vertical displacement happen in the vertex shader.
			layer.frustumCulled = false;
			return layer;
		};
		const ground = mesh(heights.x, land);
		ground.material.maskNode = inside;
		const water = mesh(heights.y, waterTint(depth));
		water.material.maskNode = inside.and(depth.greaterThan(0));
		water.visible = surface.wet;
		scene.add(ground, water);
		return ownTiles(surface, ground, water, texture);
	}
}

type TileMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial>;

/** Releases material bindings before the geometry and texture shared between layers. */
function ownTiles(
	surface: TerrainSurface,
	ground: TileMesh,
	water: TileMesh,
	texture: THREE.DataTexture
): TerrainTiles {
	let currentSurface = surface;
	let disposed = false;
	return {
		get surface(): TerrainSurface {
			return currentSurface;
		},
		update(nextSurface: TerrainSurface): boolean {
			if (disposed || !compatibleLayout(currentSurface, nextSurface)) return false;
			const pixels = texture.image.data;
			if (!(pixels instanceof Float32Array)) return false;
			pixels.set(nextSurface.pack());
			texture.needsUpdate = true;
			water.visible = nextSurface.wet;
			currentSurface = nextSurface;
			return true;
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			ground.removeFromParent();
			water.removeFromParent();
			ground.material.dispose();
			water.material.dispose();
			ground.geometry.dispose();
			texture.dispose();
		}
	};
}

function compatibleLayout(current: TerrainSurface, next: TerrainSurface): boolean {
	return (
		current.cells === next.cells &&
		current.size === next.size &&
		current.spacing === next.spacing &&
		current.wet === next.wet
	);
}

/** Computes integer lattice addresses, collapsing excess vertices on incomplete edge tiles. */
function tileNodes(surface: TerrainSurface, texture: THREE.DataTexture) {
	const { cells, size, spacing } = surface;
	const { tileCells } = defaults;
	const tiles = Math.ceil(cells / tileCells);
	const tile = vec2(instanceIndex.mod(tiles), instanceIndex.div(tiles)).floor();
	const vertices = tileCells + 1;
	const local = vec2(vertexIndex.mod(vertices), vertexIndex.div(vertices)).floor();
	const address = tile.mul(tileCells).add(local).min(cells);
	const point = address.sub(cells / 2).mul(spacing);
	const heights = textureLoad(texture, ivec2(address), 0).rg;
	const inside = varying(point)
		.abs()
		.lessThanEqual(vec2(size / 2))
		.all();
	return { address, point, heights, inside, tiles };
}

/** RG32F, one texel per vertex. Filtering would change the CPU triangle contract. */
function elevationTexture(surface: TerrainSurface): THREE.DataTexture {
	const side = surface.cells + 1;
	const texture = new THREE.DataTexture(
		surface.pack(),
		side,
		side,
		THREE.RGFormat,
		THREE.FloatType
	);
	texture.needsUpdate = true;
	return texture;
}
