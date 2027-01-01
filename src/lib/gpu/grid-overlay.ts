/** Batches the terrain-draped edges of all root grids into one line draw. */

import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { Grid } from '../sim/grid/city-grid.ts';
import { sceneRoots } from '../sim/scene-query.ts';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import { edgesFit, type GridEdges, traceEdges } from './grid-edges.ts';
import { gridMaterial } from './grid-material.ts';
import { GridStyleUniforms } from './grid-style.ts';
import type { TileWindow } from './terrain-window.ts';

type Lines = THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicNodeMaterial>;

/**
 * A8 cadence: edges are traced and uploaded once per root topology, terrain size and lattice
 * pitch. Elevations, water, camera and style reach the vertex shader as texture and uniforms.
 */
export class GridOverlay {
	/** Live uniforms, retained across scenes and rebuilds. */
	readonly style = new GridStyleUniforms();
	private edges?: GridEdges;
	private window?: TileWindow;
	private lines?: Lines;

	/** Rebuilds only the half that changed: traced edges, or the heights binding and material. */
	sync(scene: THREE.Scene, city: CityScene, surface?: TerrainSurface, window?: TileWindow): void {
		if (!surface || !window) return void this.dispose();
		const meshes = Array.from(sceneRoots(city, Grid), ({ mesh }) => mesh);
		if (!meshes.length) return void this.dispose();
		const lattice = { size: surface.size, spacing: window.spacing };
		const edges = edgesFit(this.edges, meshes, lattice) ? this.edges : traceEdges(meshes, lattice);
		if (window !== this.window || edges !== this.edges) this.mount(scene, edges, window);
	}

	/** Per frame without uploads: follows the streaming origin and the live visibility switch. */
	track(): void {
		if (!this.lines || !this.edges || !this.window) return;
		this.lines.visible = this.style.visible && this.edges.count > 0;
		const { view } = this.window;
		if (view) this.lines.position.copy(view.pool.origin);
	}

	/** Releases the draw, buffers and material. TerrainTiles owns the texture. Safe to repeat. */
	dispose(): void {
		this.lines?.removeFromParent();
		this.lines?.geometry.dispose();
		this.lines?.material.dispose();

		this.lines = undefined;
		this.edges = undefined;
		this.window = undefined;
	}

	/** Swaps replaced resources on the retained draw and disposes exactly those. */
	private mount(scene: THREE.Scene, edges: GridEdges, window: TileWindow): void {
		if (!this.lines) {
			this.lines = new THREE.LineSegments(edges.geometry, gridMaterial(window, this.style));
			// The static XZ geometry has no bounding sphere for its shader heights.
			this.lines.frustumCulled = false;
			scene.add(this.lines);
		} else {
			this.replaceBindings(this.lines, edges, window);
		}
		this.edges = edges;
		this.window = window;
	}

	private replaceBindings(lines: Lines, edges: GridEdges, window: TileWindow): void {
		if (edges !== this.edges) {
			lines.geometry.dispose();
			lines.geometry = edges.geometry;
		}
		if (window !== this.window) {
			lines.material.dispose();
			lines.material = gridMaterial(window, this.style);
			if (!window.view) lines.position.set(0, 0, 0);
		}
	}
}
