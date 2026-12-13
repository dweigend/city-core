/** Owns the lab's GPU geometry and materials for one structural Grid snapshot. */

import * as THREE from 'three/webgpu';
import type { Grid } from '#lib';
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
const rim = {
	coast: { width: 0.5, color: 0x90b4c6 },
	seam: { width: 0.32, color: 0xf3d294 }
};
const elevation = { interior: 0.02, rim: 0.045, marker: 0.07, frame: 0.08 };
const axisStops = [
	[0.12, 0.5],
	[0.88, 0.5],
	[0.5, 0.12],
	[0.5, 0.88]
] as const;

function localAxes(grid: Grid, keys: readonly string[]) {
	const positions: number[] = [];
	for (const key of keys) {
		for (const [u, v] of axisStops) {
			const { x, y, z } = grid.point(key, u, v);
			positions.push(x, y + elevation.frame, z);
		}
	}
	return lines(positions, frameStyle.color, frameStyle.opacity);
}

function lines(positions: number[], color: number, opacity = 1) {
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	const material = new THREE.LineBasicNodeMaterial({ color, opacity, transparent: opacity < 1 });
	return new THREE.LineSegments(geometry, material);
}

function boundaries({ mesh, ends, adjacent, points }: GridInspection) {
	const positions: number[] = [];
	const stops = new Set<THREE.Vector3>();
	const edges: number[] = [];
	for (const [side, twin] of mesh.twin.entries()) {
		if (twin >= 0 && side > twin) continue;
		const start = points[mesh.cellVertex[side]];
		const end = points[ends[side]];
		if (twin < 0 || mesh.district[adjacent[side]] !== mesh.district[adjacent[twin]]) {
			edges.push(side);
			stops.add(start).add(end);
			continue;
		}
		positions.push(start.x, elevation.interior, start.z, end.x, elevation.interior, end.z);
	}
	const borders = borderStrips(edges.length);
	for (const [index, side] of edges.entries()) {
		const start = points[mesh.cellVertex[side]];
		const end = points[ends[side]];
		const style = mesh.twin[side] < 0 ? rim.coast : rim.seam;
		const width = start.distanceTo(end);
		const angle = Math.atan2(start.z - end.z, end.x - start.x);
		const matrix = new THREE.Matrix4().makeRotationY(angle);
		matrix.scale(new THREE.Vector3(width, 1, style.width));
		matrix.setPosition((start.x + end.x) / 2, elevation.rim, (start.z + end.z) / 2);
		borders.setMatrixAt(index, matrix);
		borders.setColorAt(index, new THREE.Color(style.color));
	}
	return { interior: lines(positions, interiorColor), borders, markers: borderMarkers(stops) };
}

function borderStrips(count: number) {
	const strip = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
	return new THREE.InstancedMesh(strip, new THREE.MeshBasicNodeMaterial(), count);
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
