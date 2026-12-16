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

interface EdgeClassification {
	/** Index of the cell to the left of each directed half-edge. */
	readonly owner: Uint32Array;
	/** Border, seam or interior before adaptation, for distance fading. */
	readonly roles: Uint8Array;
	/** Display classes including shifted edges. Both twins always match. */
	readonly classes: Uint8Array;
}

/** Returns one fresh EDGE_CLASS value per half-edge, equal on both halves of a twin pair. */
export function meshEdgeClasses(mesh: GridMesh): Uint8Array {
	return classifyEdges(mesh).classes;
}

/** Retains district identity even when a moved endpoint changes the display class. */
export function classifyEdges(mesh: GridMesh): EdgeClassification {
	const { district, vertexMoved, twin } = mesh;
	const owner = new Uint32Array(twin.length);
	district.forEach((_, cell) => {
		owner.fill(cell, mesh.cellStart[cell], mesh.cellStart[cell + 1]);
	});
	const roles = new Uint8Array(twin.length);
	const classes = vertexMoved ? new Uint8Array(twin.length) : roles;
	for (const { side, twin, start, end } of meshSides(mesh)) {
		if (twin < 0) {
			classes[side] = roles[side] = EDGE_CLASS_BORDER;
			continue;
		}
		roles[side] =
			district[owner[side]] === district[owner[twin]] ? EDGE_CLASS_INTERIOR : EDGE_CLASS_SEAM;
		classes[side] = vertexMoved?.[start] || vertexMoved?.[end] ? EDGE_CLASS_ADAPTED : roles[side];
	}
	return { owner, roles, classes };
}
