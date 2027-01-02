/** Microclimate and masonry lines of one wall at the scale of a single moss cushion. */

import { clamp } from 'three/src/math/MathUtils.js';
import { rectDistance } from '../../contracts/opening-distance.ts';
import { type SurfaceField, sampleField } from '../../contracts/surface-field.ts';
import type { WallOpening, WallSurface } from '../../contracts/surfaces.ts';
import type { SurfaceHydrology } from '../../hydrology/hydrology-types.ts';
import { masonryMask } from '../../hydrology/masonry.ts';
import type { PioneerSpot } from './pioneer-types.ts';

/** Clear distance in meters between a pioneer and any opening. */
export const OPENING_GAP = 0.1;

const EDGE_GAP = 0.02;
/** Depth of the crack below a window sill in meters. */
const SILL_CRACK_DROP = 0.13;
/** Reach of the wet crack beyond both sill corners in meters. */
const SILL_CRACK_SIDE = 0.18;
/** A sill crack collects more water than a joint, so its distance counts less. */
const SILL_PULL = 0.5;
/** Half width in meters and shade of a recessed joint. */
const JOINT = { halfWidth: 0.05, shade: 0.32 } as const;
/** Shade below a sill, with its reach down and sideways in meters. */
const SILL = { shade: 0.4, drop: 1.1, side: 0.3 } as const;
/** Share of the light stress that a water film relieves. */
const FILM_RELIEF = 0.4;

/** Closest point on a mortar joint or sill crack. */
export interface MasonryLine {
	readonly kind: 'bed' | 'head' | 'sill';
	readonly u: number;
	readonly v: number;
	readonly distance: number;
}

/** Reads the environment of one wall. */
export class WallMicrosites {
	private readonly masonry: SurfaceField;

	/** Marks the opening cells, whose zero moisture must not dilute the masonry around them. */
	constructor(
		readonly wall: WallSurface,
		private readonly hydrology: SurfaceHydrology
	) {
		this.masonry = masonryMask(wall);
	}

	/** Microclimate on open masonry in the full sunlight of the wall. */
	spotAt(u: number, v: number): PioneerSpot {
		const light = sampleField(this.hydrology.sunlight, u, v);
		return { u, v, moisture: this.moistureAt(u, v), light };
	}

	/** Microclimate of a moss, which hides in joints, below sills and under a water film. */
	shelteredSpotAt(u: number, v: number): PioneerSpot {
		const spot = this.spotAt(u, v);
		const recess = this.nearestJoint(u, v).distance < JOINT.halfWidth ? JOINT.shade : 0;
		const film = FILM_RELIEF * sampleField(this.hydrology.runoff, u, v);
		const sill = SILL.shade * sillShade(this.wall.openings, u, v);
		return { ...spot, light: spot.light * (1 - recess) * (1 - sill) * (1 - film) };
	}

	/** Whether an outline with the given half extents keeps clear of openings and wall edges. */
	isClear(u: number, v: number, halfU: number, halfV: number): boolean {
		const { width, height, openings } = this.wall;
		const edge = Math.min(u - halfU, width - u - halfU, v - halfV, height - v - halfV);
		if (edge < EDGE_GAP) return false;
		return openings.every(
			(opening) => rectDistance(opening, u, v, halfU, halfV, OPENING_GAP) >= OPENING_GAP
		);
	}

	/** Closest horizontal or vertical mortar joint. */
	nearestJoint(u: number, v: number): MasonryLine {
		const { jointPitch, width, height } = this.wall;
		const headU = nearestLine(u, jointPitch[0], width);
		const bedV = nearestLine(v, jointPitch[1], height);
		const [toHead, toBed] = [Math.abs(u - headU), Math.abs(v - bedV)];
		return toBed <= toHead
			? { kind: 'bed', u, v: bedV, distance: toBed }
			: { kind: 'head', u: headU, v, distance: toHead };
	}

	/** Closest mortar joint or crack below a window sill. */
	nearestCrack(u: number, v: number): MasonryLine {
		let nearest = this.nearestJoint(u, v);
		for (const { u0, u1, v0 } of this.wall.openings) {
			const crackU = clamp(u, u0 - SILL_CRACK_SIDE, u1 + SILL_CRACK_SIDE);
			const crackV = v0 - SILL_CRACK_DROP;
			const distance = SILL_PULL * Math.hypot(u - crackU, v - crackV);
			if (distance < nearest.distance) {
				nearest = { kind: 'sill', u: crackU, v: crackV, distance };
			}
		}
		return nearest;
	}

	private moistureAt(u: number, v: number): number {
		const weight = sampleField(this.masonry, u, v);
		return weight > 0 ? sampleField(this.hydrology.moisture, u, v) / weight : 0;
	}
}

function nearestLine(position: number, pitch: number, extent: number): number {
	const last = Math.max(1, Math.ceil(extent / pitch) - 1);
	return clamp(Math.round(position / pitch), 1, last) * pitch;
}

function sillShade(openings: readonly WallOpening[], u: number, v: number): number {
	let shade = 0;
	for (const { u0, u1, v0 } of openings) {
		const drop = (v0 - v) / SILL.drop;
		const beside = Math.max(u0 - u, u - u1);
		if (drop > 0 && drop < 1 && beside < SILL.side) shade = Math.max(shade, 1 - drop);
	}
	return shade;
}
