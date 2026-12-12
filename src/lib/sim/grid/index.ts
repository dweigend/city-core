/** Public district, mesh and spatial query contracts for the grid simulation. */

export { Grid, type GridJSON } from './city-grid.ts';
export { type GridCell, type GridMesh, type GridPoint, locateCell } from './grid-mesh.ts';
export type {
	GridOptions,
	GridPatch,
	HexOptions,
	QuadOptions,
	SquareOptions,
	TriangleOptions
} from './grid-options.ts';
export type { Point } from './planar-geometry.ts';
