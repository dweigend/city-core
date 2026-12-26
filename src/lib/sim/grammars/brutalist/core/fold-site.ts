/** Wall stations, glazing and courses shared by the fold shell and its panes. */

import type { SurfacePoint, WallFrame } from './brutalist-frame.ts';
import type { BrutalistStreams, SurfaceStyle } from './brutalist-writer.ts';

/** Metric station inside a wall chart. An opening starts at the marked station. */
export interface FoldStation {
	readonly u: number;
	readonly fold: number;
	readonly opening?: boolean;
	readonly arris?: boolean;
}

/** Fold profile and glazing coordinates of one wall, including the corner stations. */
export interface FoldWall {
	readonly frame: WallFrame;
	readonly stations: readonly FoldStation[];
	readonly pitch: number;
	readonly glass: SurfaceStyle;
	/** Depth in meters at which a full fold would meet the voids around a corner. */
	readonly reach?: number;
}

/** Sampled slab or ribbon course. The zero elevation is the envelope foundation. */
export interface TrayCourse {
	readonly y: number;
	readonly inset: number;
	readonly recess?: number;
	readonly terrace?: number;
	readonly ribbon?: boolean;
	readonly soffit?: boolean;
}

/** A level course, optionally set back from the wall ring or raised along the parapet. */
export interface FoldCourse {
	readonly y: number;
	readonly inset?: number;
	readonly relief?: (station: FoldStation, wall: FoldWall) => number;
	readonly rise?: (station: FoldStation) => number;
	/** Offset along the wall in meters; stations stay clear of both corners. */
	readonly shear?: (station: FoldStation, wall: FoldWall) => number;
	readonly inner?: boolean;
}

/** Data shared by the body, glazing seats and crown. */
export interface FoldSite {
	readonly walls: readonly FoldWall[];
	readonly streams: BrutalistStreams;
	readonly floor: number;
	readonly datum: number;
	readonly scale: number;
}

/** Corresponding wall station rows sampled at one course elevation. */
export type FoldRing = readonly (readonly SurfacePoint[])[];

/** Uniform rail stations with the final endpoint pinned to the chart boundary. */
export function flatStations(width: number, bays: number, pitch: number): FoldStation[] {
	return Array.from({ length: bays + 1 }, (_, i) => ({
		u: i === bays ? width : i * pitch,
		fold: 0
	}));
}
