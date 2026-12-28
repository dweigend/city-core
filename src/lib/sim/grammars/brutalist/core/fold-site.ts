/** Opens and finishes a folded shell, and owns the stations and courses its parts share. */

import type { FacadeMesh } from '../../facade/facade-types.ts';
import {
	type FoldBounds,
	roundedPartyPlanes,
	type SurfacePoint,
	type WallFrame
} from './brutalist-frame.ts';
import { ringClearance } from './brutalist-ring.ts';
import type { BrutalistTier } from './brutalist-tier.ts';
import {
	type BrutalistStreams,
	brutalistStreams,
	finishBrutalist,
	type SurfaceStyle
} from './brutalist-writer.ts';

/** Metric station inside a wall chart. An opening starts at the marked station. */
export interface FoldStation {
	readonly u: number;
	readonly fold: number;
	readonly opening?: boolean;
	readonly arris?: boolean;
	/** Index of the bay that owns the station, for relief that varies from bay to bay. */
	readonly bay?: number;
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
	/** Marks the slab edge that closes a tray. */
	readonly edge?: boolean;
	/** Lowest elevation of a shaft beside a course that dips behind a parapet. */
	readonly crest?: number;
}

/** A level course, optionally set back from the wall ring or raised along the parapet. */
export interface FoldCourse {
	readonly y: number;
	readonly inset?: number;
	readonly relief?: (station: FoldStation, wall: FoldWall) => number;
	readonly rise?: (station: FoldStation) => number;
	/** Cavity occlusion of a station, none when omitted. */
	readonly shade?: (station: FoldStation, wall: FoldWall) => number;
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

/** Shares the wall charts, foundation datum and mesh reservations of a folded shell. */
export function foldSite(
	tier: BrutalistTier,
	walls: readonly FoldWall[],
	opaque: number,
	glass: number
): FoldSite {
	const { floorHeight: floor, datum, volume } = tier;
	const frames = walls.map(({ frame }) => frame);
	const streams = brutalistStreams(tier, opaque, glass, roundedPartyPlanes(frames));
	const scale = Math.min(1, ringClearance(frames) / 4);
	return { walls, streams, floor, datum: datum - volume.bottomY, scale };
}

/** Finishes a folded shell with its wall and storey counts. */
export function finishFold(
	site: FoldSite,
	bounds: FoldBounds,
	bays: number,
	openings: number
): FacadeMesh {
	const walls = site.walls.filter(({ frame }) => !frame.party).length;
	const floors = walls * Math.floor(bounds.height / bounds.floor);
	return finishBrutalist(site.streams, { walls, bays, openings, floors });
}

/** Uniform rail stations with the final endpoint pinned to the chart boundary. */
export function flatStations(width: number, bays: number, pitch: number): FoldStation[] {
	return Array.from({ length: bays + 1 }, (_, i) => ({
		u: i === bays ? width : i * pitch,
		fold: 0
	}));
}
