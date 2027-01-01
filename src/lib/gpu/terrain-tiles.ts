/** Binds a finite raster or a streaming array to the same ground and water draws. */

import { context, highpModelViewMatrix, uniform, varying, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import type { PavingMaterial } from './paving-material.ts';
import { tileCells } from './terrain-horizon.ts';
import { groundTint, waterTint, wireTint } from './terrain-material.ts';
import { type TileWindow, tileWindow } from './terrain-window.ts';

type TileMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial>;

/** Draw switch, contour opacity and triangle overlay at startup. */
const defaults = { visible: true, contours: 0.55, wireframe: false } as const;

/** Live terrain appearance (A8). */
export interface TerrainStyle {
	/** Draws ground and water with the streets painted on them. Queries and grid lines stay. */
	visible: boolean;
	/** Contour opacity from transparent to opaque. */
	contours: number;
	/** Visibility of the triangulation on both layers. */
	wireframe: boolean;
}

/** Renderer-owned live uniforms and the current tile allocation. */
export class TerrainOverlay implements TerrainStyle {
	private readonly opacity = uniform(defaults.contours);
	private readonly overlay = uniform(Number(defaults.wireframe));
	private shown: boolean = defaults.visible;
	private tiles?: TerrainTiles;

	get visible(): boolean {
		return this.shown;
	}
	set visible(visible: boolean) {
		if (typeof visible !== 'boolean') throw new RangeError('visible must be a boolean');
		this.shown = visible;
	}

	get contours(): number {
		return this.opacity.value;
	}
	set contours(value: number) {
		if (!Number.isFinite(value) || value < 0 || value > 1)
			throw new RangeError('contours must be in [0, 1]');
		this.opacity.value = value;
	}

	get wireframe(): boolean {
		return Boolean(this.overlay.value);
	}
	set wireframe(visible: boolean) {
		if (typeof visible !== 'boolean') throw new RangeError('wireframe must be a boolean');
		this.overlay.value = Number(visible);
	}

	/** Reuses compatible layouts and shares the current window with the grid overlay. */
	sync(
		scene: THREE.Scene,
		surface: TerrainSurface | undefined,
		radius: number | null,
		paving?: PavingMaterial
	): TileWindow | undefined {
		if (!surface) {
			this.dispose();
			return;
		}
		if (!this.tiles?.update(surface, radius)) {
			this.dispose();
			this.tiles = this.attach(scene, surface, radius);
		}
		this.tiles.setPaving(paving);
		return this.tiles.window;
	}

	/** Frame cadence: applies the draw switch. Only horizon mode also follows the camera. */
	track(camera: THREE.Camera, scene: THREE.Scene): void {
		this.tiles?.track(camera, scene, this.shown);
	}

	/** Releases the active draws once, keeping the style reusable across scenes. */
	dispose(): void {
		this.tiles?.dispose();
		this.tiles = undefined;
	}

	private attach(scene: THREE.Scene, surface: TerrainSurface, radius: number | null): TerrainTiles {
		const geometry = new THREE.PlaneGeometry(tileCells, tileCells, tileCells, tileCells);
		const window = tileWindow(geometry, surface, radius);
		const { address, point, heights, inside, view, normal } = window;
		const depth = varying(heights.y.sub(heights.x));
		const tint = (color: THREE.Node<'vec3'>) => {
			const ink = wireTint(color, varying(address), this.overlay);
			return view ? view.fade(ink, varying(point)) : ink;
		};
		const wet = surface.waterEnabled;
		const land = (paving?: PavingMaterial) =>
			tint(groundTint(varying(heights.x), depth, wet, this.opacity, normal, paving));
		const mesh = (height: THREE.Node<'float'>) => {
			const material = new THREE.MeshBasicNodeMaterial({ fog: false, toneMapped: false });
			material.positionNode = vec3(point.x, height, point.y);
			// Combine the snapped origin and inverse camera in float64 before upload.
			if (view) material.contextNode = context({ modelViewMatrix: highpModelViewMatrix });
			const layer = new THREE.Mesh(geometry, material);
			layer.count = window.count;
			layer.frustumCulled = false;
			return layer;
		};
		const ground = mesh(heights.x);
		if (inside) ground.material.maskNode = inside;
		const water = mesh(heights.y);
		water.material.colorNode = tint(waterTint(depth));
		const submerged = depth.greaterThan(0);
		water.material.maskNode = inside ? inside.and(submerged) : submerged;
		water.visible = surface.wet;
		const tiles = new TerrainTiles(surface, window, ground, water, land);
		scene.add(tiles.layers);
		return tiles;
	}
}

/** Owns both draws and their shared allocations for one compatible layout. */
class TerrainTiles {
	/** Both draws under one visibility switch. */
	readonly layers = new THREE.Group();
	private disposed = false;
	private paving?: PavingMaterial;

	/** Retains the snapshot for phase and field identity checks on subsequent frames. */
	constructor(
		private surface: TerrainSurface,
		readonly window: TileWindow,
		private readonly ground: TileMesh,
		private readonly water: TileMesh,
		private readonly land: (paving?: PavingMaterial) => THREE.Node<'vec3'>
	) {
		this.layers.add(ground, water);
	}

	/** Rebinds only the ground shader. The streamed pages and water draw remain resident. */
	setPaving(paving?: PavingMaterial): void {
		const { material } = this.ground;
		if (material.colorNode && this.paving === paving) return;
		this.paving = paving;
		material.colorNode = this.land(paving);
		material.needsUpdate = true;
	}

	/** A8 structural update. Streaming layers update in place on the next camera pass. */
	update(next: TerrainSurface, radius: number | null): boolean {
		const { view, texture } = this.window;
		if ((view?.pool.radius ?? null) !== radius) return false;
		if (next === this.surface) return true;
		if (next.spacing !== this.surface.spacing || next.waterEnabled !== this.surface.waterEnabled)
			return false;
		if (!view) {
			if (next.size !== this.surface.size) return false;
			texture.image.data = next.pack();
			texture.needsUpdate = true;
			this.water.visible = next.wet;
		}
		this.surface = next;
		return true;
	}

	/** Moves both layers together without mutating the caller's camera or scene graph. */
	track(camera: THREE.Camera, scene: THREE.Scene, visible: boolean): void {
		const { view } = this.window;
		this.layers.visible = visible;
		if (!view) return;
		view.track(camera, this.surface, scene);
		this.ground.position.copy(view.pool.origin);
		this.water.position.copy(view.pool.origin);
		this.ground.count = view.pool.count;
		this.water.count = view.pool.waterCount;
		this.water.visible = this.water.count > 0;
	}

	/** Releases material bindings before the geometry and texture shared between layers. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.layers.removeFromParent();
		this.ground.material.dispose();
		this.water.material.dispose();
		this.ground.geometry.dispose();
		this.window.texture.dispose();
	}
}
