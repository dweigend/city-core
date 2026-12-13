/** Public district, mesh and spatial query contracts for the grid simulation. */

export { Grid, type GridJSON } from './city-grid.ts';
export { type GridCell, type GridMesh, type GridPoint, locateCell } from './grid-mesh.ts';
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
