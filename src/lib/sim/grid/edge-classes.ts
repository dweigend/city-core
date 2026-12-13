/** Classifies every half-edge of a mesh by its topological role for renderers and labs. */

import type { GridMesh } from './grid-mesh.ts';
import { meshSides } from './mesh-boundary.ts';

/** No twin: outer border, authored gap or clipped shoreline. */
export const EDGE_CLASS_BORDER = 0;
/** Twin in a different district. */
export const EDGE_CLASS_SEAM = 1;
/** Twin in the same district. */
export const EDGE_CLASS_INTERIOR = 2;
/** Seam or interior edge with an endpoint shifted in XZ by shore or slope adaptation. */
export const EDGE_CLASS_ADAPTED = 3;

/** Returns one EDGE_CLASS value per half-edge, equal on both halves of a twin pair. */
export function meshEdgeClasses(mesh: GridMesh): Uint8Array {
	const { district, vertexMoved } = mesh;
	const owner = new Uint16Array(mesh.twin.length);
	for (const { side, cell } of meshSides(mesh)) owner[side] = district[cell];
	const classes = new Uint8Array(mesh.twin.length);
	for (const { side, twin, start, end } of meshSides(mesh)) {
		if (twin < 0) classes[side] = EDGE_CLASS_BORDER;
		else if (vertexMoved?.[start] || vertexMoved?.[end]) classes[side] = EDGE_CLASS_ADAPTED;
		else classes[side] = owner[side] === owner[twin] ? EDGE_CLASS_INTERIOR : EDGE_CLASS_SEAM;
	}
	return classes;
}
