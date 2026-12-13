/** Declares per-pattern district option contracts and their resolved default shapes. */

import type { CityNodeOptions } from '../city-node.ts';
import type { Point, Ring } from './planar-geometry.ts';

type CommonOptions = CityNodeOptions & {
	/** Target spacing in meters, at least 1e-8 and subject to mesh size limits. */
	readonly cellSize?: number;
	/** Simple XZ polygon in meters, optionally closed, clipped to its parent. */
	readonly region?: Ring;
};

type LatticeOptions = CommonOptions & {
	/** Rotation about the origin in radians. */
	readonly rotation?: number;
};

export type SquareOptions = LatticeOptions & {
	/** Square lattice with cellSize as its edge length. */
	readonly pattern?: 'square';
};

export type TriangleOptions = LatticeOptions & {
	/** Equilateral triangles with cellSize as their edge length. */
	readonly pattern: 'triangle';
};

export type HexOptions = LatticeOptions & {
	/** Regular hexagons with cellSize as the spacing between adjacent centers. */
	readonly pattern: 'hex';
};

export type CartesianOptions = LatticeOptions & {
	/** Rectangular lattice with independent X (cellSize) and Z (cellDepth) spacings. */
	readonly pattern: 'cartesian';
	/** Spacing along the rotated local Z axis in meters, at least 1e-8. Defaults to cellSize. */
	readonly cellDepth?: number;
};

export type BandsOptions = LatticeOptions & {
	/** Periodically staggered rectangular bands (cycle 3, breaks 0/0.7/2 in cellSize units). */
	readonly pattern: 'bands';
};

export type ContourOptions = LatticeOptions & {
	/** Sinusoidally warped square chart with straight convex parallelogram edges. */
	readonly pattern: 'contour';
};

export type PolarOptions = LatticeOptions & {
	/** Concentric rings and radial spokes centered on origin. */
	readonly pattern: 'polar';
	/** Number of equal angular sectors per ring, an integer in [3, 64]. */
	readonly sectors?: number;
	/** Center of the polar rings in meters as a finite [x, z] pair. */
	readonly origin?: Point;
};

export type QuadOptions = CommonOptions & {
	/** Flexible quadrilateral layout with a fixed district boundary. */
	readonly pattern: 'quad';
	/** Strength of seeded interior variation in [0, 1]. */
	readonly organic?: number;
	/** Number of smoothing passes, an integer in [0, 20]. */
	readonly relaxSteps?: number;
};

export type VoronoiOptions = CommonOptions & {
	/** Nearest-site cells clipped to the district. */
	readonly pattern: 'voronoi';
	/** Fraction of seeded site jitter in [0, 1], default 0.7. */
	readonly organic?: number;
	/** Lloyd iterations, an integer in [0, 20], default 2. */
	readonly relaxSteps?: number;
};

export type PolygonsOptions = CommonOptions & {
	/** Organic parcels with 10 m target spacing by default, or an authored override. */
	readonly pattern: 'polygons';
	/** Seeded layout variation in [0, 1], default 0.75. */
	readonly organic?: number;
	/** Boundary-pinned smoothing passes, an integer in [0, 20], default 4. */
	readonly relaxSteps?: number;
	/** Override generation with nonempty simple XZ rings in meters with disjoint interiors. Gaps are allowed. */
	readonly polygons?: readonly Ring[];
};

/** Optional conformance shared by all districts of a root Grid. */
export interface GridAdaptOptions {
	/** Sample ground elevation in meters. Defaults to 'none'. */
	readonly terrain?: 'none' | 'height';
	/** 'morph' pulls nearby corners to the waterline, 'clip' drops submerged cells. Default 'none'. */
	readonly shore?: 'none' | 'morph' | 'clip';
	/** Nonnegative rise per horizontal meter at the slope boundary. Omit to disable. */
	readonly maxGrade?: number;
}

type PatternOptions =
	| SquareOptions
	| TriangleOptions
	| HexOptions
	| CartesianOptions
	| BandsOptions
	| ContourOptions
	| PolarOptions
	| QuadOptions
	| VoronoiOptions
	| PolygonsOptions;

export type GridOptions = PatternOptions & {
	/** Root-only settings applied after stitching the entire district tree. */
	readonly adapt?: GridAdaptOptions;
};

export type GridPatch = Partial<GridOptions>;
export type SquareValues = Required<Omit<SquareOptions, 'name'>>;
export type TriangleValues = Required<Omit<TriangleOptions, 'name'>>;
export type HexValues = Required<Omit<HexOptions, 'name'>>;
export type CartesianValues = Required<Omit<CartesianOptions, 'name'>>;
export type BandsValues = Required<Omit<BandsOptions, 'name'>>;
export type ContourValues = Required<Omit<ContourOptions, 'name'>>;
export type PolarValues = Required<Omit<PolarOptions, 'name'>>;
export type QuadValues = Required<Omit<QuadOptions, 'name'>>;
export type VoronoiValues = Required<Omit<VoronoiOptions, 'name'>>;
export type PolygonsValues = Required<Omit<PolygonsOptions, 'name' | 'polygons'>> &
	Pick<PolygonsOptions, 'polygons'>;

export type GridValues =
	| SquareValues
	| TriangleValues
	| HexValues
	| CartesianValues
	| BandsValues
	| ContourValues
	| PolarValues
	| QuadValues
	| VoronoiValues
	| PolygonsValues;
