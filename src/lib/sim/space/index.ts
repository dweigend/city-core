/** Public Space node, metrics, and topology contracts. */

export { Space } from './space.ts';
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
} from './space-complex.ts';
export {
	maxCellsPerZone,
	maxFloorsPerColumn,
	type SpaceInputs,
	type SpaceJSON,
	type SpaceOptions,
	type SpacePattern,
	spacePatterns
} from './space-options.ts';
export type { SpaceCell, SpaceNeighbors, SpacePoint, SpaceZoneName } from './space-queries.ts';
