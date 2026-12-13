/** Batches the visible, terrain-draped edges of all root grids into one line draw. */

import { color, positionGeometry } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { Grid } from '../sim/grid/city-grid.ts';
import { type GridMesh, POSITION_STRIDE } from '../sim/grid/grid-mesh.ts';
import { meshPoints, meshSides } from '../sim/grid/mesh-boundary.ts';
import type { Point } from '../sim/grid/planar-geometry.ts';
import { terrainTrace } from '../sim/grid/terrain-trace.ts';
import { drapeSurface, type TerrainSurface } from '../sim/terrain/terrain-surface.ts';
import type { HorizonView } from './terrain-window.ts';

/** Warm sRGB ink, vertical clearance in meters and allocation headroom for moving edges. */
const style = { color: 0xfff4ce, lift: 0.18, headroom: 1.25 } as const;

type Lines = THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicNodeMaterial>;

/** A8 uploads only on a changed surface or grid snapshot. Owns at most one batch. */
export class GridOverlay {
	private surface?: TerrainSurface;
	private meshes: readonly GridMesh[] = [];
	private lines?: Lines;
	private view?: HorizonView;

	/** Keeps the batch attached to the renderer's three.js scene across compatible updates. */
	sync(scene: THREE.Scene, city: CityScene, surface?: TerrainSurface, view?: HorizonView): void {
		if (this.view !== view) this.dispose();
		if (!surface) return void this.dispose();
		const meshes: GridMesh[] = [];
		for (const child of city.children) {
			if (child instanceof Grid) meshes.push(child.mesh);
		}
		if (!meshes.length) return void this.dispose();
		if (
			surface === this.surface &&
			meshes.length === this.meshes.length &&
			meshes.every((mesh, i) => mesh === this.meshes[i])
		)
			return;
		const positions: number[] = [];
		const drawn = meshes.length > 1 ? new Set<string>() : undefined;
		const ground = view ? drapeSurface(surface, view.pool.spacing) : surface;
		for (const mesh of meshes) appendMesh(positions, ground, mesh, drawn);
		this.upload(scene, positions, view);
		this.view = view;
		this.meshes = meshes;
		this.surface = surface;
	}

	/** Releases the batch and cached snapshots on removal or renderer teardown. */
	dispose(): void {
		this.view = undefined;
		this.lines?.removeFromParent();
		this.lines?.geometry.dispose();
		this.lines?.material.dispose();
		this.lines = undefined;
		this.meshes = [];
		this.surface = undefined;
	}

	private upload(scene: THREE.Scene, positions: number[], view?: HorizonView): void {
		if (!positions.length) {
			if (this.lines) this.lines.visible = false;
			return;
		}
		if (
			!this.lines ||
			this.lines.geometry.getAttribute('position').array.length < positions.length
		) {
			this.dispose();
			this.lines = createLines(positions.length, view);
			scene.add(this.lines);
		}
		const { geometry } = this.lines;
		const attribute = geometry.getAttribute('position');
		attribute.array.set(positions);
		attribute.needsUpdate = true;
		geometry.setDrawRange(0, positions.length / POSITION_STRIDE);
		this.lines.visible = true;
	}
}

function createLines(length: number, view?: HorizonView): Lines {
	const geometry = new THREE.BufferGeometry();
	const capacity = Math.ceil((length * style.headroom) / POSITION_STRIDE);
	const position = new THREE.BufferAttribute(
		new Float32Array(capacity * POSITION_STRIDE),
		POSITION_STRIDE
	);
	geometry.setAttribute('position', position.setUsage(THREE.DynamicDrawUsage));
	const material = new THREE.LineBasicNodeMaterial({
		color: style.color,
		fog: false,
		toneMapped: false
	});
	if (view) material.colorNode = view.fade(color(style.color).rgb, positionGeometry.xz, true);
	const lines = new THREE.LineSegments(geometry, material);
	// A single world batch has no static bounding sphere across river ticks.
	lines.frustumCulled = false;
	return lines;
}

function appendMesh(
	positions: number[],
	surface: TerrainSurface,
	mesh: GridMesh,
	drawn?: Set<string>
): void {
	const points = meshPoints(mesh);
	for (const { side, twin, start, end } of meshSides(mesh)) {
		if (side < twin) continue;
		const first = points[start];
		const last = points[end];
		if (drawn && alreadyDrawn(drawn, first, last)) continue;
		appendTrace(positions, surface, terrainTrace(surface, first, last));
	}
}

/** Twins remove duplicates within a root. Coincident roots need an undirected world key. */
function alreadyDrawn(drawn: Set<string>, first: Point, last: Point): boolean {
	const key = [String(first), String(last)].sort().join('/');
	if (drawn.has(key)) return true;
	drawn.add(key);
	return false;
}

/** Each interior triangle crossing ends one segment and starts its successor. */
function appendTrace(positions: number[], surface: TerrainSurface, trace: Point[]): void {
	for (const [i, [x, z]] of trace.entries()) {
		const y = surface.sample(x, z).height + style.lift;
		if (i > 0) positions.push(x, y, z);
		if (i < trace.length - 1) positions.push(x, y, z);
	}
}
