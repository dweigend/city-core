/** Maps a shared plane vertex to the finite crop or one page of the moving window. */

import {
	attribute,
	instanceIndex,
	ivec2,
	mix,
	positionView,
	smoothstep,
	textureLoad,
	uniform,
	varying,
	vec2,
	vec3,
	vertexIndex
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import { defaults } from './renderer-options.ts';
import { halo, horizonSpacing, TerrainHorizon, tileCells } from './terrain-horizon.ts';

/** Fraction of the visible radius at which ground, water and grid begin to blend into the sky. */
const fadeStart = 0.72;
/** Atmospheric path length in meters. Orthographic camera standoff is arbitrary. */
const hazeLength = 2500;

/** Live uniforms shared by terrain layers and the world-space grid. No owned GPU allocations. */
export class HorizonView {
	private readonly focus = new THREE.Vector3();
	private readonly forward = new THREE.Vector3();
	private readonly local = uniform(new THREE.Vector2());
	private readonly world = uniform(new THREE.Vector2());
	private readonly perspective = uniform(0);
	private readonly radius = uniform(0);
	private readonly sky = uniform(new THREE.Color(defaults.background));

	/** The pool's texture and instance attribute belong to the shared tile draws. */
	constructor(readonly pool: TerrainHorizon) {}

	/** Orthographic cameras orbit the ground. Perspective views stream around the eye. */
	track(camera: THREE.Camera, surface: TerrainSurface, scene: THREE.Scene): void {
		this.perspective.value = Number(camera instanceof THREE.PerspectiveCamera);
		camera.getWorldPosition(this.focus);
		camera.getWorldDirection(this.forward);
		if (camera instanceof THREE.OrthographicCamera && this.forward.y < 0) {
			const distance = THREE.MathUtils.clamp(
				-this.focus.y / this.forward.y,
				camera.near,
				camera.far
			);
			this.focus.addScaledVector(this.forward, distance);
			// Refine the focus against the ground below the orbit target.
			const altitude = surface.topAt(this.focus.x, this.focus.z);
			const correction = (altitude - this.focus.y) / this.forward.y;
			const depth = THREE.MathUtils.clamp(distance + correction, camera.near, camera.far);
			this.focus.addScaledVector(this.forward, depth - distance);
		}
		this.radius.value = this.pool.stream(surface, this.focus, this.forward);
		const { x, z } = this.focus;
		this.world.value.set(x, z);
		this.local.value.set(x - this.pool.origin.x, z - this.pool.origin.z);
		const { background } = scene;
		if (background instanceof THREE.Color) this.sky.value.copy(background);
		else this.sky.value.setHex(defaults.background);
	}

	/** Exclude grid fragments beyond the loaded radius, where array slots can hold other tiles. */
	contains(point: THREE.Node<'vec2'>): THREE.Node<'bool'> {
		return point.sub(this.world).length().lessThan(this.radius);
	}

	/** Distances stay in the coordinate frame of each draw. */
	fade(tint: THREE.Node<'vec3'>, point: THREE.Node<'vec2'>, world = false): THREE.Node<'vec3'> {
		const distance = point.sub(world ? this.world : this.local).length();
		const rim = smoothstep(this.radius.mul(fadeStart), this.radius, distance);
		const path = mix(distance, positionView.length(), this.perspective);
		const opticalDepth = path.div(hazeLength);
		const transmission = opticalDepth.mul(opticalDepth).negate().exp();
		const blend = rim.oneMinus().mul(transmission).oneMinus();
		return mix(tint.sqrt(), this.sky.rgb.sqrt(), blend).pow(2);
	}
}

/** Either addressing scheme with its heights texture, discriminated by the streaming view. */
export type TileWindow = ReturnType<typeof tileWindow>;

/** Uploads a surface's RG32F raster once per layout. The caller owns disposal. */
function heightTexture(surface: TerrainSurface): THREE.DataTexture {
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

/** Selects only the addressing scheme. Both layouts feed the same RG32F vertex displacement. */
export function tileWindow(
	geometry: THREE.PlaneGeometry,
	surface: TerrainSurface,
	radius: number | null
) {
	const side = tileCells + 1;
	const local = vec2(vertexIndex.mod(side), vertexIndex.div(side)).floor();
	if (!radius) return finiteWindow(surface, local);
	const spacing = horizonSpacing(surface.spacing, radius);
	const pool = new TerrainHorizon(spacing, radius);
	geometry.setAttribute('terrainTile', pool.descriptors);
	const tile = attribute('terrainTile', 'vec3');
	const point = tile.xy.add(local).mul(spacing);
	const read = (address: THREE.Node<'vec2'>) =>
		textureLoad(pool.texture, ivec2(address.add(halo)), 0).depth(tile.z).rg;
	return {
		view: new HorizonView(pool),
		spacing,
		cells: undefined,
		texture: pool.texture,
		point,
		heights: read(local),
		normal: terrainNormal(local, read, spacing),
		address: local,
		inside: undefined,
		count: 0
	};
}

/** Collapses excess vertices on incomplete tiles and crops partial cells at the exact boundary. */
function finiteWindow(surface: TerrainSurface, local: THREE.Node<'vec2'>) {
	const { cells, size, spacing } = surface;
	const texture = heightTexture(surface);
	const tiles = Math.ceil(cells / tileCells);
	const tile = vec2(instanceIndex.mod(tiles), instanceIndex.div(tiles)).floor();
	const address = tile.mul(tileCells).add(local).min(cells);
	const point = address.sub(cells / 2).mul(spacing);
	const read = (texel: THREE.Node<'vec2'>) => textureLoad(texture, ivec2(texel), 0).rg;
	const inside = varying(point)
		.abs()
		.lessThanEqual(vec2(size / 2))
		.all();
	return {
		view: undefined,
		spacing,
		cells,
		texture,
		point,
		heights: read(address),
		normal: terrainNormal(address, read, spacing, cells),
		address,
		inside,
		count: tiles * tiles
	};
}

/** Central elevation differences in world axes, one-sided only at a finite raster's perimeter. */
function terrainNormal(
	address: THREE.Node<'vec2'>,
	read: (texel: THREE.Node<'vec2'>) => THREE.Node<'vec2'>,
	spacing: number,
	cells?: number
): THREE.Node<'vec3'> {
	const before = cells ? address.sub(1).max(0) : address.sub(1);
	const after = cells ? address.add(1).min(cells) : address.add(1);
	const span = after.sub(before).mul(spacing);
	const west = read(vec2(before.x, address.y)).x;
	const east = read(vec2(after.x, address.y)).x;
	const north = read(vec2(address.x, before.y)).x;
	const south = read(vec2(address.x, after.y)).x;
	const gradient = vec3(west.sub(east).div(span.x), 1, north.sub(south).div(span.y));
	return varying(gradient).normalize();
}
