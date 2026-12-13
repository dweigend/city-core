/** Owns the lab's GPU geometry and materials for one structural Grid snapshot. */

import * as THREE from 'three/webgpu';
import { EDGE_CLASS_BORDER, EDGE_CLASS_SEAM, type Grid, meshEdgeClasses } from '#lib';
import type { GridInspection } from './grid-lab-inspector.ts';
import { createSurfaces } from './grid-lab-surfaces.ts';

interface GridDrawing {
	/** Updates the two cell uniforms, using -1 for no hit. */
	highlight(hover: number, selection: number): void;
	/** Toggles the existing local axes without resampling the grid. */
	setFrames(visible: boolean): void;
	/** Idempotently detaches all layers and releases buffers, instances and materials. */
	dispose(): void;
}

interface RimStyle {
	/** Strip width in meters. */
	readonly width: number;
	/** sRGB hex color. */
	readonly color: number;
}

/** One undirected border or seam edge between two shared inspection points. */
interface RimEdge {
	readonly start: THREE.Vector3;
	readonly end: THREE.Vector3;
	readonly style: RimStyle;
}

/** Mounts a snapshot in the lab scene. Replace it only after structural edits (A8). */
export function drawGrid(
	scene: THREE.Scene,
	grid: Grid,
	inspection: GridInspection,
	showFrames: boolean
): GridDrawing {
	const { fill, highlight } = createSurfaces(inspection);
	const axes = localAxes(grid, inspection.mesh.cellKeys);
	axes.visible = showFrames;
	const { interior, borders, markers } = boundaries(inspection);
	const layers = [fill, interior, borders, markers, axes];
	scene.add(...layers);

	function setFrames(visible: boolean): void {
		axes.visible = visible;
	}

	function dispose(): void {
		if (!layers.length) return;
		scene.remove(...layers);
		for (const layer of layers) {
			layer.geometry.dispose();
			layer.material.dispose();
		}
		borders.dispose();
		markers.dispose();
		layers.length = 0;
	}

	return { highlight, setFrames, dispose };
}

const frameStyle = { color: 0xd8e9da, opacity: 0.54 };
const interiorColor = 0x172b33;
const marker = { radius: 0.34, segments: 8, color: 0xffe6bc };
/** Edge classes drawn as wide strips. Every other class draws as a thin interior line. */
const rims = new Map<number, RimStyle>([
	[EDGE_CLASS_BORDER, { width: 0.5, color: 0x90b4c6 }],
	[EDGE_CLASS_SEAM, { width: 0.32, color: 0xf3d294 }]
]);
/** X, Y and Z per line vertex. */
const positionSize = 3;
const elevation = { interior: 0.02, rim: 0.045, marker: 0.07, frame: 0.08 };
const axisStops = [
	[0.12, 0.5],
	[0.88, 0.5],
	[0.5, 0.12],
	[0.5, 0.88]
] as const;

function localAxes(grid: Grid, keys: readonly string[]) {
	const positions = keys.flatMap((key) => cellAxes(grid, key));
	return lines(positions, frameStyle.color, frameStyle.opacity);
}

/** Both local axes of one cell as two lifted segments. */
function cellAxes(grid: Grid, key: string): number[] {
	return axisStops.flatMap(([u, v]) => {
		const { x, y, z } = grid.point(key, u, v);
		return [x, y + elevation.frame, z];
	});
}

function lines(positions: number[], color: number, opacity = 1) {
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, positionSize));
	const material = new THREE.LineBasicNodeMaterial({ color, opacity, transparent: opacity < 1 });
	return new THREE.LineSegments(geometry, material);
}

/** Splits the undirected edges by their shared Grid edge class into thin lines and rim strips. */
function boundaries({ mesh, ends, points }: GridInspection) {
	const classes = meshEdgeClasses(mesh);
	const positions: number[] = [];
	const edges: RimEdge[] = [];
	for (const [side, twin] of mesh.twin.entries()) {
		// Both halves of a twin pair share one class, so the lower half-edge draws the pair.
		if (twin >= 0 && side > twin) continue;
		const start = points[mesh.cellVertex[side]];
		const end = points[ends[side]];
		const style = rims.get(classes[side]);
		if (style) edges.push({ start, end, style });
		else positions.push(start.x, elevation.interior, start.z, end.x, elevation.interior, end.z);
	}
	const stops = new Set(edges.flatMap(({ start, end }) => [start, end]));
	return {
		interior: lines(positions, interiorColor),
		borders: borderStrips(edges),
		markers: borderMarkers(stops)
	};
}

/** Orients one unit strip per rim edge through a single reused matrix, scale and color. */
function borderStrips(edges: readonly RimEdge[]) {
	const strip = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
	const borders = new THREE.InstancedMesh(strip, new THREE.MeshBasicNodeMaterial(), edges.length);
	const matrix = new THREE.Matrix4();
	const scale = new THREE.Vector3();
	const color = new THREE.Color();
	for (const [index, { start, end, style }] of edges.entries()) {
		const angle = Math.atan2(start.z - end.z, end.x - start.x);
		matrix.makeRotationY(angle).scale(scale.set(start.distanceTo(end), 1, style.width));
		matrix.setPosition((start.x + end.x) / 2, elevation.rim, (start.z + end.z) / 2);
		borders.setMatrixAt(index, matrix);
		borders.setColorAt(index, color.set(style.color));
	}
	return borders;
}

function borderMarkers(stops: Set<THREE.Vector3>) {
	const disc = new THREE.CircleGeometry(marker.radius, marker.segments).rotateX(-Math.PI / 2);
	const material = new THREE.MeshBasicNodeMaterial({ color: marker.color });
	const markers = new THREE.InstancedMesh(disc, material, stops.size);
	const matrix = new THREE.Matrix4();
	let index = 0;
	for (const point of stops) {
		markers.setMatrixAt(index++, matrix.makeTranslation(point.x, elevation.marker, point.z));
	}
	return markers;
}
