/** Drops submerged cells and compacts the survivors into a smaller valid mesh. */

import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { FRAME_STRIDE, type GridMesh, POSITION_STRIDE } from './grid-mesh.ts';
import { meshPoints, meshSides } from './mesh-boundary.ts';
import { center, type Point } from './planar-geometry.ts';
import { submerged } from './terrain-trace.ts';

interface Compaction {
	/** Surviving source indices in ascending order. */
	readonly kept: readonly number[];
	/** Compacted index per source index, or -1 when dropped. */
	readonly target: Int32Array;
}

/** A cell floods once this share of its ring vertices lies underwater. */
const FLOODED_VERTEX_SHARE = 0.5;

/** Keeps dry cells in mesh order. Edges facing a dropped cell lose their twin. */
export function clipShore(mesh: GridMesh, surface: TerrainSurface): GridMesh {
	const points = meshPoints(mesh);
	const wet = points.map(([x, z]) => submerged(surface, x, z));
	const keep = Uint8Array.from(mesh.cellKeys, (_, cell) =>
		Number(!flooded(mesh, points, wet, surface, cell))
	);
	return keep.includes(0) ? keepCells(mesh, keep) : mesh;
}

/** Underwater at the ring center, or at no fewer than the flooded share of ring vertices. */
function flooded(
	mesh: GridMesh,
	points: readonly Point[],
	wet: readonly boolean[],
	surface: TerrainSurface,
	cell: number
): boolean {
	const ring = Array.from(mesh.cellVertex.subarray(mesh.cellStart[cell], mesh.cellStart[cell + 1]));
	const wetCount = ring.filter((vertex) => wet[vertex]).length;
	if (wetCount >= FLOODED_VERTEX_SHARE * ring.length) return true;
	const [x, z] = center(ring.map((vertex) => points[vertex]));
	return submerged(surface, x, z);
}

/** Renumbers kept cells, their half-edges and the vertices they still use. */
function keepCells(mesh: GridMesh, keep: Uint8Array): GridMesh {
	const keepSide = new Uint8Array(mesh.twin.length);
	const keepVertex = new Uint8Array(mesh.vertexKeys.length);
	for (const { side, cell, start } of meshSides(mesh)) {
		keepSide[side] = keep[cell];
		keepVertex[start] ||= keep[cell];
	}
	const cells = compaction(keep);
	const sides = compaction(keepSide);
	const vertices = compaction(keepVertex);
	const firstSide = (cell: number) => sides.target[mesh.cellStart[cell]];
	const twinSide = (side: number) => (mesh.twin[side] < 0 ? -1 : sides.target[mesh.twin[side]]);
	const { vertexMoved } = mesh;
	return Object.freeze({
		position: gather(mesh.position, vertices.kept, POSITION_STRIDE),
		cellStart: Uint32Array.from([...cells.kept.map(firstSide), sides.kept.length]),
		cellVertex: Uint32Array.from(sides.kept, (side) => vertices.target[mesh.cellVertex[side]]),
		twin: Int32Array.from(sides.kept, twinSide),
		frame: gather(mesh.frame, cells.kept, FRAME_STRIDE),
		district: Uint16Array.from(cells.kept, (cell) => mesh.district[cell]),
		districtKeys: mesh.districtKeys,
		cellKeys: Object.freeze(cells.kept.map((cell) => mesh.cellKeys[cell])),
		vertexKeys: Object.freeze(vertices.kept.map((vertex) => mesh.vertexKeys[vertex])),
		...(vertexMoved && {
			vertexMoved: Uint8Array.from(vertices.kept, (vertex) => vertexMoved[vertex])
		})
	});
}

function compaction(keep: Uint8Array): Compaction {
	const kept: number[] = [];
	const target = new Int32Array(keep.length).fill(-1);
	keep.forEach((flag, index) => {
		if (flag) target[index] = kept.push(index) - 1;
	});
	return { kept, target };
}

/** Copies one fixed-size record per kept index. */
function gather(source: Float32Array, kept: readonly number[], stride: number): Float32Array {
	const packed = new Float32Array(kept.length * stride);
	kept.forEach((index, i) => {
		packed.set(source.subarray(index * stride, (index + 1) * stride), i * stride);
	});
	return packed;
}
