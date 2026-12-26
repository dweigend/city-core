/** Public entry point for the headless simulation, rendering, and seeded randomness. */

export { CityRenderer } from './gpu/city-renderer.ts';
export type { EnvelopeLodStyle, EnvelopeOverrides, EnvelopeStyle } from './gpu/envelope-style.ts';
export type { AnalyticField, EnvelopeView } from './gpu/envelope-style-options.ts';
export type { CityStyle, PathsStyle } from './gpu/flow-style.ts';
export type { GridStyle } from './gpu/grid-style.ts';
export type {
	CityRendererOptions,
	RenderStats,
	StageSpec,
	SunSpec
} from './gpu/renderer-options.ts';
export type { ShadowReceiver } from './gpu/shadow-receiver.ts';
export type { SkywaysStyle } from './gpu/skyway-style.ts';
export type { SpaceStyle } from './gpu/space-style.ts';
export type { TerrainStyle } from './gpu/terrain-tiles.ts';
export type { CityBlock } from './sim/city/blocks.ts';
export { City } from './sim/city/city.ts';
export type {
	BlockOverrides,
	CityJSON,
	CityMassingInputs,
	CityMassingOptions,
	CityOptions
} from './sim/city/city-options.ts';
export type { CityChanges, CitySnapshot } from './sim/city/city-snapshot.ts';
export type { BuildingTier, CityUnit } from './sim/city/massing.ts';
export type {
	ChangeEvent,
	ChangeListener,
	CityNodeJSON,
	CityNodeOptions
} from './sim/city-node.ts';
export { CityNode } from './sim/city-node.ts';
export type { CitySceneJSON, CitySceneOptions } from './sim/city-scene.ts';
export { CityScene } from './sim/city-scene.ts';
export * from './sim/envelope/index.ts';
export type { BrutalistPattern } from './sim/grammars/brutalist/index.ts';
export {
	type BrutalistFinish,
	type BrutalistGlass,
	type BrutalistParams,
	type BrutalistPresetName,
	type BrutalistSystem,
	type CladdingKind,
	type CoordinateGrammar,
	type FacadeAppearance,
	type FacadeBooleanParameter,
	type FacadeBuildOptions,
	type FacadeChoiceParameter,
	type FacadeGrammar,
	type FacadeLod,
	type FacadeMesh,
	type FacadeMeshBuffers,
	type FacadeNumberParameter,
	type FacadeParameterDescriptor,
	type FacadePlan,
	type FacadeStats,
	type GrammarDefinition,
	type GrammarPlan,
	grammars,
	type HistoricParams,
	type HistoricPresetName,
	type IndustrialParams,
	type IndustrialPresetName,
	MaterialRole,
	type ParameterMap,
	type ParamRange,
	type ParamSpec,
	type Recipe,
	type RecipeLibrary,
	type RecipeSlot,
	type RecipesOptions,
	type RecipesParams,
	type RecipesPick,
	type RecipesPlan,
	type RecipesPresetName,
	type SpectrumParams,
	type SpectrumPlan,
	type SpectrumPresetName
} from './sim/grammars/index.ts';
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
export type { BridgeSection } from './sim/paths/bridge-axis.ts';
export type { BridgeDeck } from './sim/paths/bridge-deck.ts';
export type { Bridge, Bridgehead } from './sim/paths/bridge-seats.ts';
export type { Landmass } from './sim/paths/landmasses.ts';
export type { PathScope, PathsInputs, PathsJSON, PathsOptions } from './sim/paths/path-options.ts';
export type { PathPlan } from './sim/paths/path-plan.ts';
export type { PathTraffic } from './sim/paths/path-traffic.ts';
export { Paths } from './sim/paths/paths.ts';
export type { Junction, PathNetwork, Street } from './sim/paths/street-graph.ts';
export type { StreetWidth } from './sim/paths/street-widths.ts';
export type {
	GroundLink,
	LinkLoad,
	LinkReason,
	LinkReport,
	LinkRequest,
	LinkStrategy,
	Port,
	PortKind,
	PortRef,
	Section,
	UnitRef,
	Vec2,
	Vec3
} from './sim/ports.ts';
export { hashSeed, resolveSeed, rng } from './sim/seeded-random.ts';
export type { AdapterKind, AdapterOptions, AdapterResult } from './sim/skyways/adapter.ts';
export { auditSkywayPlan, type SkywayAudit } from './sim/skyways/audit.ts';
export type { ClearanceCheckOptions } from './sim/skyways/clearance.ts';
export { type ClearanceWorld, createClearanceWorld } from './sim/skyways/clearance-world.ts';
export {
	type SkywayMetrics,
	type SkywayPattern,
	type SkywaysInputs,
	type SkywaysJSON,
	type SkywaysOptions,
	type SkywayTagRule,
	skywayPatterns
} from './sim/skyways/skyway-options.ts';
export type {
	SkywayCoreMarker,
	SkywayLayerPlan,
	SkywayPad,
	SkywayPatch,
	SkywayPlan,
	SkywayRun
} from './sim/skyways/skyway-plan.ts';
export type { SkywayTopology } from './sim/skyways/skyway-topology.ts';
export { Skyways } from './sim/skyways/skyways.ts';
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
export type { TerrainSurface } from './sim/terrain/terrain-surface.ts';
export type { ValueRule, ValueSchema } from './sim/value-validation.ts';
