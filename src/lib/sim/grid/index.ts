/** Public district, mesh and spatial query contracts for the grid simulation. */

import type { CityNode } from '../city-node.ts';
import { CityScene } from '../city-scene.ts';
import { Grid } from './city-grid.ts';

export { locateCell } from './cell-lookup.ts';
export { Grid, type GridJSON } from './city-grid.ts';

/** Finds the first direct Grid of the closest ancestor scene. */
export function findSceneGrid(node: CityNode): Grid | undefined {
	let ancestor = node.parent;
	while (ancestor && !(ancestor instanceof CityScene)) ancestor = ancestor.parent;
	return ancestor?.children.find((child) => child instanceof Grid);
}
export {
	EDGE_CLASS_ADAPTED,
	EDGE_CLASS_BORDER,
	EDGE_CLASS_INTERIOR,
	EDGE_CLASS_SEAM,
	meshEdgeClasses
} from './edge-classes.ts';
export type { GridCell, GridMesh, GridPoint } from './grid-mesh.ts';
export type {
	BandsOptions,
	CartesianOptions,
	ContourOptions,
	GridAdaptOptions,
	GridOptions,
	GridPatch,
	HexOptions,
	PolarOptions,
	PolygonsOptions,
	QuadOptions,
	SquareOptions,
	TriangleOptions,
	VoronoiOptions
} from './grid-options.ts';
export type { Point, Ring } from './planar-geometry.ts';
