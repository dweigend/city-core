/** Public entry point for the headless simulation, rendering, and seeded randomness. */

export type { CityRendererOptions, RenderStats } from './gpu/city-renderer.ts';
export { CityRenderer } from './gpu/city-renderer.ts';
export type { GridStyle } from './gpu/grid-style.ts';
export type { SpaceStyle } from './gpu/space-style.ts';
export type {
	ChangeEvent,
	ChangeListener,
	CityNodeJSON,
	CityNodeOptions
} from './sim/city-node.ts';
export { CityNode } from './sim/city-node.ts';
export type { CitySceneJSON, CitySceneOptions } from './sim/city-scene.ts';
export { CityScene } from './sim/city-scene.ts';
export {
	type BandsOptions,
	type CartesianOptions,
	type ContourOptions,
	EDGE_CLASS_ADAPTED,
	EDGE_CLASS_BORDER,
	EDGE_CLASS_INTERIOR,
	EDGE_CLASS_SEAM,
	Grid,
	type GridAdaptOptions,
	type GridCell,
	type GridJSON,
	type GridMesh,
	type GridOptions,
	type GridPatch,
	type GridPoint,
	type HexOptions,
	locateCell,
	meshEdgeClasses,
	type Point,
	type PolarOptions,
	type PolygonsOptions,
	type QuadOptions,
	type Ring,
	type SquareOptions,
	type TriangleOptions,
	type VoronoiOptions
} from './sim/grid/index.ts';
export { hashSeed, resolveSeed, rng } from './sim/seeded-random.ts';
export type { CeilingOptions, CeilingPoint } from './sim/space/ceiling.ts';
export { Space } from './sim/space/space.ts';
export {
	CELL_ZONE_ABOVE,
	CELL_ZONE_BURIED,
	CELL_ZONE_CUT,
	FACE_ORIENTATION_CEILING,
	FACE_ORIENTATION_FLOOR,
	FACE_ORIENTATION_WALL,
	FACE_ROLE_BORDER,
	FACE_ROLE_INTERIOR,
	FACE_ROLE_INTERNAL,
	FACE_ROLE_SEAM,
	type SpaceComplex,
	validateSpaceComplex
} from './sim/space/space-complex.ts';
export {
	maxCellsPerZone,
	maxFloorsPerColumn,
	type SpaceInputs,
	type SpaceJSON,
	type SpaceOptions,
	type SpacePattern,
	spacePatterns
} from './sim/space/space-options.ts';
export type {
	SpaceCell,
	SpaceNeighbors,
	SpacePoint,
	SpaceZoneName
} from './sim/space/space-queries.ts';
export { Terrain } from './sim/terrain/terrain.ts';
export type {
	RiverPattern,
	TerrainInputs,
	TerrainJSON,
	TerrainOptions
} from './sim/terrain/terrain-inputs.ts';
export type { ValueRule, ValueSchema } from './sim/value-validation.ts';
