/** Walls, tiers and drawing contexts that the planner and all builders share. */

import type { Scope } from '../../../envelope/envelope-scope.ts';
import type { TierVolume } from '../../../envelope/envelope-volume.ts';
import type { Vec2 } from '../../../ports.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { FacadeWall } from '../../facade/facade-wall.ts';
import type { StoreyBand } from '../../facade/storey-bays.ts';
import type { TubePaint } from '../tube-paints.ts';
import type { TierLoft } from './tier-loft.ts';

/** Wall-local point in meters: x along the wall, y above the tier floor, z outward. */
export type Point = readonly [x: number, y: number, z: number];

/** Polygon corner; a missing normal is flat and a missing UV is the local `(x, y)`. */
export interface Corner {
	readonly at: Point;
	readonly normal?: Point;
	readonly uv?: Vec2;
}

/** Axis-aligned box in wall-local meters. */
export interface BoxSpec {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
}

/** Receives the polygons of one material pass: a mesh stream or a triangle counter. */
export interface TubeSink {
	/** Accepts a counterclockwise triangle or quad in the frame of `wall`. */
	polygon(wall: TubeWall, paint: TubePaint, corners: readonly Corner[]): void;
}

/** Fineness at which the kits draw one part. */
export interface PartDetail {
	readonly lod: FacadeLod;
	/** Draws collars, brackets, hubs and base plates. */
	readonly hasJoints: boolean;
	/** Upper limit of the sides of round sections. */
	readonly maxSides: number;
}

/** Streams and fineness of one part. */
export interface DrawContext {
	readonly opaque: TubeSink;
	readonly glass: TubeSink;
	readonly detail: PartDetail;
	/** All walls of a lofted tier, for pipes that run around its corners. */
	readonly walls?: readonly TubeWall[];
}

/** Wall of a tier with corner cuts, joints and party planes. */
export interface TubeWall extends FacadeWall {
	/** Carries the upright plan of the wall onto a tapered or curved profile. */
	readonly loft?: TierLoft;
}

/** One planned tier; all heights are tier-local meters above `volume.bottomY`. */
export interface TubeTier {
	readonly volume: TierVolume;
	/** World scopes of all walls in ring order. */
	readonly scopes: readonly Scope[];
	/** All walls in ring order, including party walls. */
	readonly walls: readonly TubeWall[];
	/** Walls that receive a facade. */
	readonly dressed: readonly TubeWall[];
	readonly height: number;
	/** Storeys over the full height. */
	readonly storeys: readonly StoreyBand[];
	/** Upper end of the plinth and lower end of the skin. */
	readonly facadeY0: number;
	/** Storeys clipped to `[facadeY0, height]`, without gaps. */
	readonly facadeStoreys: readonly StoreyBand[];
	readonly isGround: boolean;
	/** Carries another tier and therefore no crown or plant. */
	readonly isCovered: boolean;
	readonly seed: number;
	/** Safe distance of the exoskeleton axis from the wall between inner corners. */
	readonly exo: number;
	/** Profile of tapered and curved tiers; `ring` and walls describe their upright reference. */
	readonly loft?: TierLoft;
	/** Upright tier on the narrow top ring that carries the plant of a lofted tier. */
	readonly roof?: TubeTier;
	/** Marks such a narrow top, whose plant stays compact and never overhangs. */
	readonly isApex?: boolean;
}
