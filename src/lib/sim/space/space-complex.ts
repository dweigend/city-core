/** Packs cell geometry and provenance-linked portals into a single snapshot. */

import type { Vec3 } from './polyhedron.ts';

export { validateSpaceComplex } from './complex-validation.ts';

/** Face that is neither a floor nor a ceiling. */
export const FACE_ORIENTATION_WALL = 0;
/** Outward face pointing downward. */
export const FACE_ORIENTATION_FLOOR = 1;
/** Outward face pointing upward. */
export const FACE_ORIENTATION_CEILING = 2;
/** Face without a neighboring cell. */
export const FACE_ROLE_BORDER = 0;
/** Portal between different blocks in one district. */
export const FACE_ROLE_INTERIOR = 1;
/** Portal across a district boundary. */
export const FACE_ROLE_SEAM = 2;
/** Portal between slices or fragments of the same block or column. */
export const FACE_ROLE_INTERNAL = 3;
/** Cell entirely at or above the local ground range. */
export const CELL_ZONE_ABOVE = 0;
/** Cell spans part of the local ground range. */
export const CELL_ZONE_CUT = 1;
/** Cell entirely below the local ground range. */
export const CELL_ZONE_BURIED = 2;
/** Frozen snapshot. Treat its typed-array buffers as read-only. */
export interface SpaceComplex {
	/** Interleaved XYZ in meters per vertex. */
	readonly position: Float64Array;
	/** First face of each cell, followed by the total face count. */
	readonly cellStart: Int32Array;
	/** First vertex index of each face, followed by the total index count. */
	readonly faceStart: Int32Array;
	/** Vertex indices of outward-wound face loops. */
	readonly faceVertex: Int32Array;
	/** Owning cell index per face. */
	readonly faceCell: Int32Array;
	/** Opposing face index, or -1 at an open boundary. */
	readonly twin: Int32Array;
	/** Interleaved XYZ unit outward normals per face. */
	readonly faceNormal: Float64Array;
	/** Area in square meters per face. */
	readonly faceArea: Float64Array;
	/** Geometric orientation per face, as FACE_ORIENTATION_*. */
	readonly faceOrientation: Uint8Array;
	/** Topological role per face, as FACE_ROLE_*. */
	readonly faceRole: Uint8Array;
	/** Stable address per cell. */
	readonly cellKeys: readonly string[];
	/** Terrain relationship per cell, as CELL_ZONE_*. */
	readonly cellZone: Uint8Array;
	/** Index into districtKeys per cell. */
	readonly cellDistrict: Uint16Array;
	/** Grid district keys in mesh order. */
	readonly districtKeys: readonly string[];
	/** Signed world-Y floor index per cell. */
	readonly cellFloor: Int32Array;
	/** Interleaved XYZ centroids in meters per cell. */
	readonly cellCenter: Float64Array;
	/** Volume in cubic meters per cell. */
	readonly cellVolume: Float64Array;
	/** World-Y floor spacing in meters. */
	readonly floorHeight: number;
	/** Number of distinct twin pairs across district boundaries. */
	readonly seamTwinCount: number;
}

/** Geometry and metadata from one generator cell, with local vertex indices. */
export interface DraftCell {
	/** XYZ coordinates in meters. */
	readonly vertices: readonly Vec3[];
	/** Outward face loops. */
	readonly faces: readonly (readonly number[])[];
	/** Exact provenance tag per face. */
	readonly tags: readonly string[];
	/** Optional orientation per face; omitted entries use the normal. */
	readonly orientations?: readonly (number | undefined)[];
	/** Explicit twin address for faces split by floor snapping. */
	readonly pairKeys?: readonly (string | undefined)[];
	/** Stable cell address. Slices use a parent key followed by @ and the floor. */
	readonly key: string;
	/** Generator block or grid column address shared by its fragments and slices. */
	readonly blockKey: string;
	/** Terrain relationship as CELL_ZONE_*. */
	readonly zone: number;
	/** Index into districtKeys. */
	readonly districtIndex: number;
	/** Signed world-Y floor index. */
	readonly floor: number;
	/** Grid column owning a piece of a nonconvex district, if partitioned. */
	readonly part?: string;
	/** Whether a power cell has a world-datum slice. Omitted on stack cells. */
	readonly sliced?: boolean;
	/** Whether a degenerate end slab was absorbed at a snapped floor plane. */
	readonly snapped?: boolean;
	/** Exact centroid in meters when computed by the generator. */
	readonly center?: Vec3;
	/** Exact volume in cubic meters when computed by the generator. */
	readonly volume?: number;
}
