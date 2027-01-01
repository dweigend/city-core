/**
 * Neutral surface contracts that hydrology, ecology and all growers share (A1, A9).
 * Growers read these records only and never see an Envelope or a facade grammar.
 */

import type { Vec2, Vec3 } from '../../ports.ts';
import type { GroundRelief } from './ground-relief.ts';

/** Local `(u, v, w)` frame in meters. The axes are unit vectors and `w` points off the surface. */
export interface SurfaceFrame {
	readonly origin: Vec3;
	readonly u: Vec3;
	readonly v: Vec3;
	readonly w: Vec3;
}

/** Axis-aligned rectangle in local `(u, v)` meters. */
export interface SurfaceRect {
	readonly u0: number;
	readonly v0: number;
	readonly u1: number;
	readonly v1: number;
}

/** Glazed or door aperture that no plant may cover. */
export interface WallOpening extends SurfaceRect {
	readonly kind: 'window' | 'door';
}

/** One vertical facade face of a building tier. */
export interface WallSurface extends SurfaceFrame {
	/** Stable address `${building}/${tier}/${edge}` (A6). */
	readonly key: string;
	/** Key of the owning building. */
	readonly building: string;
	readonly width: number;
	readonly height: number;
	readonly openings: readonly WallOpening[];
	/** Trellis axes in local `u` meters that attract climbers. */
	readonly guides: readonly number[];
	/** Distance of the frame in front of the raw masonry, so vines clear the facade relief. */
	readonly reliefOffset: number;
	/** Reach of steps or a planted bank at the wall foot that standing hardware must clear. */
	readonly footing: number;
	/** Stone course pitch `[u, v]` in meters for habitats in mortar joints. */
	readonly jointPitch: readonly [number, number];
}

/** Outward parapet or cornice lip that carries hanging strands. */
export interface Ledge {
	readonly key: string;
	readonly building: string;
	readonly origin: Vec3;
	readonly u: Vec3;
	readonly w: Vec3;
	readonly span: number;
	/** Free height below the lip in meters. */
	readonly dropClearance: number;
	readonly overhang: number;
}

/** Soil height above the slab of a planting deck in meters. */
export const SOIL_DEPTH = 0.18;

/** Patch that carries grasses, cushions and shrubs. */
export interface PlantingSurface extends SurfaceFrame {
	readonly key: string;
	readonly width: number;
	readonly depth: number;
	/** Unplanted border in meters. */
	readonly margin: number;
	/** Areas that stay free of plants. */
	readonly obstacles: readonly SurfaceRect[];
	/** Share of rain in (0, 1] that leaves the deck as runoff. */
	readonly runoffCoeff: number;
	/** Shape of natural ground. Roof decks are level and have none. */
	readonly relief?: GroundRelief;
}

/** Level roof or terrace planting patch. */
export interface DeckSurface extends PlantingSurface {
	readonly building: string;
}

/** Natural ground that needs no building. */
export interface GroundSurface extends PlantingSurface {
	readonly relief: GroundRelief;
}

/** Tree at ground level with a lean away from the nearest facades. */
export interface TreeSlot {
	readonly key: string;
	readonly position: Vec3;
	readonly pitRadius: number;
	readonly scale: number;
	readonly lean: readonly [number, number];
}

/** Water path from one surface to another. */
export interface SurfaceLink {
	readonly fromKey: string;
	readonly toKey: string;
	/** Start of the contact on the target in local `u` meters. */
	readonly u0: number;
	readonly u1: number;
	readonly kind: 'spill' | 'overhang';
	/** Projection of an overhang in meters. */
	readonly projection: number;
}

/** Upright prism of one building tier that blocks sun and wind-driven rain. */
export interface Occluder {
	readonly building: string;
	/** Footprint in world XZ meters. */
	readonly ring: readonly Vec2[];
	readonly bottomY: number;
	readonly topY: number;
}

/** Drip line along a facade in local wall meters. */
export interface DripLine {
	readonly building: string;
	readonly wallKey: string;
	readonly u0: number;
	readonly u1: number;
	readonly v: number;
	readonly litersPerHourPerMeter: number;
}

/** Rain cistern that collects the roofs of one building and feeds its drip lines. */
export interface Cistern {
	readonly building: string;
	readonly position: Vec3;
	readonly radius: number;
	readonly height: number;
	readonly capacityLiters: number;
}

/** Strip of plain masonry over the full height of a wall. */
export interface FacadeSlot {
	readonly wall: WallSurface;
	/** Center of the strip along the wall in meters. */
	readonly u: number;
	readonly width: number;
}

/** Strips of one building that are reserved before any planting is planned. */
export interface SlotAllocation {
	readonly building: string;
	readonly cistern?: FacadeSlot;
	readonly algae?: FacadeSlot;
	readonly trellises: readonly FacadeSlot[];
	/** Remaining strips, sunny ones only where enough are left. */
	readonly rest: readonly FacadeSlot[];
}

/** Complete surface inventory of one Flora node: its buildings or its own ground. */
export interface FloraSurfaces {
	readonly walls: readonly WallSurface[];
	readonly ledges: readonly Ledge[];
	readonly decks: readonly DeckSurface[];
	/** Authored ground. It is empty while the node greens buildings. */
	readonly grounds: readonly GroundSurface[];
	readonly treeSlots: readonly TreeSlot[];
	readonly links: readonly SurfaceLink[];
	readonly occluders: readonly Occluder[];
	readonly dripLines: readonly DripLine[];
	readonly cisterns: readonly Cistern[];
	/** Free masonry strips for hardware, by building. */
	readonly slots: readonly SlotAllocation[];
	/** Party walls touch a neighbor and stay bare. */
	readonly skippedPartyWalls: number;
}

/** Maps local `(u, v, w)` meters of a surface frame to world meters. */
export function surfaceToWorld(frame: SurfaceFrame, u: number, v: number, w: number): Vec3 {
	const { origin, u: a, v: b, w: c } = frame;
	return [
		origin[0] + a[0] * u + b[0] * v + c[0] * w,
		origin[1] + a[1] * u + b[1] * v + c[1] * w,
		origin[2] + a[2] * u + b[2] * v + c[2] * w
	];
}

/** Maps local meters measured from the raw masonry plane behind the relief to world meters. */
export function masonryToWorld(wall: WallSurface, u: number, v: number, w: number): Vec3 {
	return surfaceToWorld(wall, u, v, w - wall.reliefOffset);
}
