/** Public entry point for the headless simulation, rendering, and seeded randomness. */

export type { CityRendererOptions, RenderStats } from './gpu/city-renderer.ts';
export { CityRenderer } from './gpu/city-renderer.ts';
export type { GridStyle } from './gpu/grid-style.ts';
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
export { Terrain } from './sim/terrain/terrain.ts';
export type {
	RiverPattern,
	TerrainInputs,
	TerrainJSON,
	TerrainOptions
} from './sim/terrain/terrain-inputs.ts';
export type { ValueRule, ValueSchema } from './sim/value-validation.ts';
