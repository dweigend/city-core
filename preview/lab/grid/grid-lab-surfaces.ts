/** Builds static cell triangles and shades adjacency with two live TSL uniforms. */

import { Earcut } from 'three/src/extras/Earcut.js';
import {
	attribute,
	color,
	Fn,
	float,
	hash,
	Loop,
	mix,
	select,
	storage,
	uint,
	uniform,
	varying
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { GridInspection } from './grid-lab-inspector.ts';

interface GridSurfaces {
	/** The drawing owns this mesh, including both read-only storage attributes. */
	readonly fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>;
	/** Changes only uniform values. A cell index of -1 clears that highlight. */
	highlight(hover: number, selection: number): void;
}

/** Allocates the fill once per snapshot. Geometry disposal releases its adjacency tables too. */
export function createSurfaces(inspection: GridInspection): GridSurfaces {
	const geometry = triangles(inspection);
	const hover = uniform(-1);
	const selection = uniform(-1);
	const neighbors = new THREE.StorageBufferAttribute(inspection.adjacent, 1);
	const offsets = new THREE.StorageBufferAttribute(inspection.mesh.cellStart, 1);
	geometry.setAttribute('neighbors', neighbors);
	geometry.setAttribute('offsets', offsets);
	const adjacent = storage(neighbors, 'int', neighbors.count).toReadOnly();
	const starts = storage(offsets, 'uint', offsets.count).toReadOnly();
	const tint = Fn(() => {
		const cell = attribute('cellIndex', 'float');
		const index = uint(cell);
		const amount = hash(index).mul(palette.variation);
		const shade = mix(attribute('tone', 'vec3'), color(palette.highlight).rgb, amount).toVar();
		const start = starts.element(index);
		const end = starts.element(index.add(1));
		Loop({ type: 'uint', start, end }, ({ i }) => {
			const other = float(adjacent.element(i));
			const hit = other.greaterThanEqual(0).and(other.equal(hover).or(other.equal(selection)));
			shade.assign(select(hit, color(palette.neighbor).rgb, shade));
		});
		const hovered = select(cell.equal(hover), color(palette.hover).rgb, shade);
		return select(cell.equal(selection), color(palette.selection).rgb, hovered);
	});
	const material = new THREE.MeshBasicNodeMaterial();
	material.colorNode = varying(tint());
	function highlight(over: number, pinned: number): void {
		hover.value = over;
		selection.value = pinned;
	}
	return { fill: new THREE.Mesh(geometry, material), highlight };
}

/** XYZ positions and linear RGB tones have the same component count. */
const VECTOR_SIZE = 3;

/** District inks and fractional seeded brightness variation. */
const palette = {
	highlight: 0xffffff,
	districts: [0x9a6d4d, 0x527f70, 0x476173],
	variation: 0.06,
	hover: 0xf9dda4,
	selection: 0xe7a872,
	neighbor: 0xa2c7af
} as const;

function triangles({ rings, mesh }: GridInspection): THREE.BufferGeometry {
	const positions: number[] = [];
	const tones: number[] = [];
	const cells: number[] = [];
	const colors = palette.districts.map((tone) => new THREE.Color(tone));
	function appendCell(cell: number): void {
		const ring = rings[cell];
		const tone = colors[mesh.district[cell] % colors.length];
		// Reverse XZ winding so the front faces point up.
		const indices = Earcut.triangulate(ring.flatMap(({ x, z }) => [x, z])).reverse();
		for (const index of indices) {
			ring[index].toArray(positions, positions.length);
			tone.toArray(tones, tones.length);
			cells.push(cell);
		}
	}
	for (const cell of rings.keys()) appendCell(cell);
	return new THREE.BufferGeometry()
		.setAttribute('position', new THREE.Float32BufferAttribute(positions, VECTOR_SIZE))
		.setAttribute('tone', new THREE.Float32BufferAttribute(tones, VECTOR_SIZE))
		.setAttribute('cellIndex', new THREE.Float32BufferAttribute(cells, 1));
}
