/**
 * Reads hood, fin and terrace proportions of a wall from the sun at the two solstice noons.
 *
 * Adapted from `city-reference/geometry-sun-direction.ts` after Spencer 1971, "Fourier series
 * representation of the position of the sun", Search 2(5), 172.
 */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { WallFrame } from '../brutalist-frame.ts';

const DEGREES = Math.PI / 180;
const YEAR_DAYS = 365;
/** Days of the June and the December solstice, counted from 1 on January 1. */
const JUNE = 172;
const DECEMBER = 355;
/** Walls whose normal meets the sun at a smaller cosine need no shade. */
const GRAZING = 0.04;
/** Largest offset of a fin along the wall per meter of its depth. */
const MAX_LEAN = 0.6;

/** Noon sun of both solstices in world space: +X east, +Y up, +Z south. */
export interface SolarSite {
	readonly summer: Vector3;
	readonly winter: Vector3;
	/** Rotation of the lot about the vertical axis in radians, as in `rotateY`. */
	readonly turn: number;
}

/** Shading proportions of one wall, all per meter. */
export interface WallSun {
	/** Hood depth per meter of window height, zero on a wall that needs no shade. */
	readonly hood: number;
	/** Offset of the fins along the wall per meter of depth, against the rays. */
	readonly lean: number;
	/** Setback per meter of height of a terrace plane that faces the winter sun squarely. */
	readonly terrace: number;
}

/** Finds both solstice suns of a site; the longer day is always the summer one. */
export function solarSite(latitude: number, azimuth: number): SolarSite {
	const days = latitude < 0 ? [DECEMBER, JUNE] : [JUNE, DECEMBER];
	const [summer, winter] = days.map((day) => sunDirection(latitude * DEGREES, day, 12));
	return { summer, winter, turn: azimuth * DEGREES };
}

/** Evaluates a wall by dot products with the fixed world suns alone. */
export function wallSun({ normal, along }: WallFrame, { summer, winter, turn }: SolarSite) {
	const outward = turned(normal, turn);
	const high = summer.dot(outward);
	const low = winter.dot(outward);
	const shaded = high > GRAZING;
	const lateral = shaded ? summer.dot(turned(along, turn)) / high : 0;
	const terrace = Math.abs(low) > GRAZING ? (winter.y * low) / (1 - winter.y ** 2) : 0;
	return {
		hood: shaded ? high / summer.y : 0,
		lean: Math.max(-MAX_LEAN, Math.min(MAX_LEAN, lateral)),
		terrace
	} satisfies WallSun;
}

/**
 * Unit vector toward the sun.
 *
 * @param latitude - Radians, positive to the north.
 * @param day - Day of the year, 1 on January 1.
 * @param hour - Apparent solar time; 12 is noon.
 */
export function sunDirection(latitude: number, day: number, hour: number): Vector3 {
	const tilt = declination((2 * Math.PI * (day - 1)) / YEAR_DAYS);
	const hourAngle = (Math.PI / 12) * (hour - 12);
	const meridian = Math.cos(tilt) * Math.cos(hourAngle);
	const axial = Math.sin(tilt);
	return new Vector3(
		-Math.cos(tilt) * Math.sin(hourAngle),
		Math.sin(latitude) * axial + Math.cos(latitude) * meridian,
		Math.sin(latitude) * meridian - Math.cos(latitude) * axial
	);
}

/** Solar declination in radians, within 0.0006 of the ephemeris. */
function declination(phase: number): number {
	return (
		0.006918 -
		0.399912 * Math.cos(phase) +
		0.070257 * Math.sin(phase) -
		0.006758 * Math.cos(2 * phase) +
		0.000907 * Math.sin(2 * phase) -
		0.002697 * Math.cos(3 * phase) +
		0.00148 * Math.sin(3 * phase)
	);
}

/** Direction of the lot in world space, by the same convention as `Matrix4.makeRotationY`. */
function turned({ x, z }: Vector3, angle: number): Vector3 {
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	return new Vector3(x * cos + z * sin, 0, z * cos - x * sin);
}
