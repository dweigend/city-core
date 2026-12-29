/** Footprint, height and sun of a whole building: the reference frame of all scalar fields. */

import type { EnvelopeVolume } from '../../envelope/envelope-volume.ts';
import type { Vec2 } from '../../ports.ts';

/** Inclusive interval in meters. */
export type Extent = readonly [min: number, max: number];

/** World-space extents shared by all tiers of one building. */
export interface FacadeSite {
	readonly bottomY: number;
	readonly topY: number;
	/** Footprint from west to east. */
	readonly east: Extent;
	/** Horizontal unit vector toward the sun. */
	readonly sun: Vec2;
	/** Footprint measured along `sun`. */
	readonly sunward: Extent;
}

/**
 * Horizontal unit vector toward the sun for a compass bearing in degrees: 0° north (-Z), 90° east
 * (+X), 180° south (+Z).
 */
export function sunVector(azimuth: number): Vec2 {
	const angle = (azimuth * Math.PI) / 180;
	return [Math.sin(angle), -Math.cos(angle)];
}

/** Measures the footprint of all tiers. */
export function planSite({ tiers, bottomY, topY }: EnvelopeVolume, azimuth: number): FacadeSite {
	const corners = tiers.flatMap(({ ring }) => ring);
	const sun = sunVector(azimuth);
	return {
		bottomY,
		topY,
		east: extentOf(corners.map(([x]) => x)),
		sun,
		sunward: extentOf(corners.map(([x, z]) => x * sun[0] + z * sun[1]))
	};
}

function extentOf(values: readonly number[]): Extent {
	return [Math.min(...values), Math.max(...values)];
}
