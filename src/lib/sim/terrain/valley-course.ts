/** Resolves the winding trunk valley and its adjoining dry catchments in world meters. */

import { lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { hashSeed, rng } from '../seeded-random.ts';
import { simplex2d } from './noise-simplex-2d.ts';

export interface ValleySection {
	/** Station along the regional drainage direction in meters. */
	readonly downstream: number;
	/** Signed normal distance to the trunk in meters. */
	readonly across: number;
	/** Signed distance to the nearest receiving valley in meters. */
	readonly lateral: number;
	/** Zero for the river, signed integer for each dry catchment beyond the divide. */
	readonly basin: number;
	/** Mean half-width of the valley floor in meters. */
	readonly width: number;
	/** Confinement from open basin (0) to gorge (1). */
	readonly gorge: number;
	/** Signed tendency toward the outside of a bend in [-1, 1]. */
	readonly outer: number;
	/** Trunk floor elevation as a fraction of relief. */
	readonly floor: number;
}

/** Bend wavelengths and excursions in meters. The curvature transition is in inverse meters. */
const bends = {
	primary: [2400, 236],
	secondary: [2400 * ((1 + Math.sqrt(5)) / 2), 152],
	curvature: 0.00085,
	turn: 2 * Math.PI
} as const;

/** Mean distance in meters from a receiving valley to its divide. */
export const divideDistance = 650;

/** Horizontal scales in meters. Only the floor drops, by at most a quarter of the relief. */
const valley = {
	width: [25, 170],
	basinLength: 1430,
	opening: [-0.67, 0.67],
	datum: 0.14,
	drop: 0.25,
	profileLength: 10000,
	catchment: 2 * divideDistance,
	warp: 148,
	warpLength: 920,
	transition: [240, 1040]
} as const;

/** Keeps the river near the city center and bounds the distortion of remote catchments. */
export function valleyCourse(
	seed: number
): (downstream: number, transverse: number) => ValleySection {
	const primary = bend(...bends.primary, rng(seed, 'valley-bend')());
	const secondary = bend(...bends.secondary, rng(seed, 'valley-fold')());
	const noise = simplex2d(hashSeed(seed, 'terrain', 'valley-width'));
	const divide = simplex2d(hashSeed(seed, 'terrain', 'divide'));
	return (downstream, transverse) => {
		const first = primary(downstream);
		const second = secondary(downstream);
		const distance = transverse - first.shift - second.shift;
		const normal = distance / Math.hypot(1, first.slope + second.slope);
		const remote = smoothstep(Math.abs(normal), ...valley.transition);
		const warp = divide(downstream / valley.warpLength, transverse / valley.warpLength);
		const across = lerp(normal, distance + warp * valley.warp, remote);
		const basin = Math.round(across / valley.catchment);
		const openness = smoothstep(noise(downstream / valley.basinLength, 0), ...valley.opening);
		return {
			downstream,
			across,
			lateral: across - basin * valley.catchment,
			basin,
			width: lerp(...valley.width, openness),
			gorge: 1 - openness,
			// The outer bank lies opposite the center of curvature.
			outer: -Math.tanh((first.curvature + second.curvature) / bends.curvature),
			floor: valley.datum - valley.drop * Math.tanh(downstream / valley.profileLength)
		};
	};
}

/** Analytic derivatives avoid sampling adjacent stations or storing a centerline. */
function bend(wavelength: number, amplitude: number, phase: number) {
	const frequency = bends.turn / wavelength;
	const angle = bends.turn * phase;
	const origin = amplitude * Math.sin(angle);
	return (station: number) => {
		const heading = frequency * station + angle;
		const excursion = amplitude * Math.sin(heading);
		return {
			shift: excursion - origin,
			slope: frequency * amplitude * Math.cos(heading),
			curvature: -frequency * frequency * excursion
		};
	};
}
