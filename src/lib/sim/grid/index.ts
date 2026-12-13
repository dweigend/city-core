/** Public district, mesh and spatial query contracts for the grid simulation. */

export { locateCell } from './cell-lookup.ts';
export { Grid, type GridJSON } from './city-grid.ts';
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
