/** Batches the terrain-draped edges of all root grids into one line draw. */

import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { drapeSurface, type TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import { GridDrape } from './grid-drape.ts';
import { edgesFit, type GridEdges, rootMeshes, sameMeshes, traceEdges } from './grid-edges.ts';
import { gridMaterial } from './grid-material.ts';
import { GridStyleUniforms } from './grid-style.ts';
import type { TileWindow } from './terrain-window.ts';

type Lines = THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicNodeMaterial>;

/**
 * A8 cadence: edges are traced and uploaded once per root snapshots, terrain size and lattice
 * pitch. Elevations, water, camera and style reach the vertex shader as texture and uniforms.
 */
export class GridOverlay {
	/** Live uniforms, retained across scenes and rebuilds. */
	readonly style = new GridStyleUniforms();
	private surface?: TerrainSurface;
	private edges?: GridEdges;
	private drape?: GridDrape;
	private lines?: Lines;

	/** Rebuilds only the half that changed: traced edges, or the heights binding and material. */
	sync(scene: THREE.Scene, city: CityScene, surface?: TerrainSurface, window?: TileWindow): void {
		const meshes = rootMeshes(city);
		if (!surface || !window || !meshes.length) return void this.dispose();
		const bound = surface === this.surface && window === this.drape?.window;
		if (bound && sameMeshes(this.edges, meshes)) return;
		const { view } = window;
		const lattice = view ? drapeSurface(surface, view.pool.spacing) : surface;
		const edges = edgesFit(this.edges, meshes, lattice) ? this.edges : traceEdges(meshes, lattice);
		const kept = this.drape?.fits(window, lattice) ? this.drape : undefined;
		if (!bound) kept?.update(lattice);
		this.mount(scene, edges, kept ?? new GridDrape(window, lattice));
		this.surface = surface;
	}

	/** Per frame without uploads: follows the streaming origin and the live visibility switch. */
	track(): void {
		if (!this.lines || !this.edges || !this.drape) return;
		this.lines.visible = this.style.visible && this.edges.count > 0;
		const { view } = this.drape.window;
		if (view) this.lines.position.copy(view.pool.origin);
	}

	/** Releases the draw, its buffers, material and owned heights. Safe to repeat. */
	dispose(): void {
		this.lines?.removeFromParent();
		this.lines?.geometry.dispose();
		this.lines?.material.dispose();
		this.drape?.dispose();
		this.lines = undefined;
		this.edges = undefined;
		this.drape = undefined;
		this.surface = undefined;
	}

	/** Swaps replaced resources on the retained draw and disposes exactly those. */
	private mount(scene: THREE.Scene, edges: GridEdges, drape: GridDrape): void {
		const lines = this.lines ?? attachLines(scene);
		if (edges !== this.edges) {
			lines.geometry.dispose();
			lines.geometry = edges.geometry;
		}
		if (drape !== this.drape) {
			this.drape?.dispose();
			lines.material.dispose();
			lines.material = gridMaterial(drape, this.style, drape.window.view);
		}
		this.lines = lines;
		this.edges = edges;
		this.drape = drape;
	}
}

/** Starts with empty placeholders. One world batch has no static bounding sphere to cull by. */
function attachLines(scene: THREE.Scene): Lines {
	const lines = new THREE.LineSegments(
		new THREE.BufferGeometry(),
		new THREE.LineBasicNodeMaterial()
	);
	lines.frustumCulled = false;
	scene.add(lines);
	return lines;
}
