/** Maps a shared plane vertex to the finite crop or one page of the moving window. */

import {
	attribute,
	instanceIndex,
	ivec2,
	mix,
	smoothstep,
	textureLoad,
	uniform,
	varying,
	vec2,
	vertexIndex
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import { defaults } from './renderer-stage.ts';
import { TerrainHorizon, tileCells } from './terrain-horizon.ts';

/** Fraction of the visible radius at which ground, water and grid begin to blend into the sky. */
const fadeStart = 0.72;

/** Live uniforms shared by terrain layers and the world-space grid. No owned GPU allocations. */
export class HorizonView {
	private readonly focus = new THREE.Vector3();
	private readonly forward = new THREE.Vector3();
	private readonly local = uniform(new THREE.Vector2());
	private readonly world = uniform(new THREE.Vector2());
	private readonly radius = uniform(0);
	private readonly sky = uniform(new THREE.Color(defaults.background));

	/** The pool's texture and instance attribute belong to the shared tile draws. */
	constructor(readonly pool: TerrainHorizon) {}

	/** Orthographic cameras orbit the ground. Perspective views stream around the eye. */
	track(camera: THREE.Camera, surface: TerrainSurface, scene: THREE.Scene): void {
		camera.getWorldPosition(this.focus);
		camera.getWorldDirection(this.forward);
		if (camera instanceof THREE.OrthographicCamera && this.forward.y < 0) {
			const distance = THREE.MathUtils.clamp(
				-this.focus.y / this.forward.y,
				camera.near,
				camera.far
			);
			this.focus.addScaledVector(this.forward, distance);
			// A sloping world can rise above the original datum by kilometers on long flights.
			const altitude = surface.topAt(this.focus.x, this.focus.z);
			const correction = (altitude - this.focus.y) / this.forward.y;
			const depth = THREE.MathUtils.clamp(distance + correction, camera.near, camera.far);
			this.focus.addScaledVector(this.forward, depth - distance);
		}
		this.radius.value = this.pool.stream(surface, this.focus, this.forward);
		const { x, z } = this.focus;
		this.world.value.set(x, z);
		this.local.value.set(x - this.pool.origin.x, z - this.pool.origin.z);
		if (scene.background instanceof THREE.Color) this.sky.value.copy(scene.background);
	}

	/** Distances stay in the coordinate frame of each draw. */
	fade(tint: THREE.Node<'vec3'>, point: THREE.Node<'vec2'>, world = false): THREE.Node<'vec3'> {
		const distance = point.sub(world ? this.world : this.local).length();
		const blend = smoothstep(this.radius.mul(fadeStart), this.radius, distance);
		return mix(tint, this.sky, blend);
	}
}

/** Selects only the addressing scheme. Both layouts feed the same RG32F vertex displacement. */
export function tileWindow(
	geometry: THREE.PlaneGeometry,
	surface: TerrainSurface,
	radius: number | null,
	spacing: number
) {
	const side = tileCells + 1;
	const local = vec2(vertexIndex.mod(side), vertexIndex.div(side)).floor();
	if (!radius) return finiteWindow(surface, local);
	const pool = new TerrainHorizon(spacing, radius);
	geometry.setAttribute('terrainTile', pool.descriptors);
	const tile = attribute('terrainTile', 'vec4');
	const point = tile.xy.add(local).mul(tile.z);
	const heights = textureLoad(pool.texture, ivec2(local), 0).depth(tile.w).rg;
	return {
		view: new HorizonView(pool),
		texture: pool.texture,
		point,
		heights,
		address: local,
		inside: undefined,
		count: 0,
		wet: surface.waterEnabled
	};
}

/** Collapses excess vertices on incomplete tiles and crops partial cells at the exact boundary. */
function finiteWindow(surface: TerrainSurface, local: THREE.Node<'vec2'>) {
	const { cells, size, spacing } = surface;
	const side = cells + 1;
	const texture = new THREE.DataTexture(
		surface.pack(),
		side,
		side,
		THREE.RGFormat,
		THREE.FloatType
	);
	texture.needsUpdate = true;
	const tiles = Math.ceil(cells / tileCells);
	const tile = vec2(instanceIndex.mod(tiles), instanceIndex.div(tiles)).floor();
	const address = tile.mul(tileCells).add(local).min(cells);
	const point = address.sub(cells / 2).mul(spacing);
	const heights = textureLoad(texture, ivec2(address), 0).rg;
	const inside = varying(point)
		.abs()
		.lessThanEqual(vec2(size / 2))
		.all();
	return {
		view: undefined,
		texture,
		point,
		heights,
		address,
		inside,
		count: tiles * tiles,
		wet: surface.wet
	};
}
