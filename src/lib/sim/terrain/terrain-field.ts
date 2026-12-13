/** Evaluates the world-space river corridor and its flood level independently of window size. */

import { lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { hashSeed, rng } from '../seeded-random.ts';
import { simplex2d } from './noise-simplex-2d.ts';
import type { TerrainInputs } from './terrain-inputs.ts';
import { valleyProfile } from './valley-profile.ts';
import { sineMeander } from './water-sine-meander.ts';

type Landscape = Omit<TerrainInputs, 'size' | 'spacing'>;
interface Elevations {
	/** Ground elevation in meters. */
	readonly height: number;
	/** Water elevation in meters, equal to ground when all sources are off. */
	readonly level: number;
}

/** Reach and drift distances in meters, bearings in radians, excess length as a ratio. */
const course = {
	arcRange: [310, 380],
	bearingLimit: 0.32,
	turn: 2 * Math.PI,
	excess: 0.32,
	drift: 18,
	wavelength: 710,
	datumShare: 0.085, // fraction of relief above the origin
	referenceLength: 3000,
	maxGrade: 0.024,
	dischargeGrade: 0.002 // meters and m/m
} as const;

/** Dimensions in meters, bed transition in half-widths and depression threshold in noise units. */
const riverbed = {
	baseWidth: 5,
	widthGain: 8, // half-width at minimum flow and additional half-width
	baseDepth: 1,
	depthGain: 3,
	freeboard: 1.4,
	bank: [0.38, 1.32],
	hollowScale: 112,
	hollowDepth: 4.5,
	hollowThreshold: 0.46
} as const;

/** Prepares seed-dependent fields once. Each XZ evaluation has bounded cost. */
export function terrainField(
	landscape: Landscape,
	seed: number
): (x: number, z: number) => Elevations {
	const { relief, terraces, roughness, runoff, sea, sinuosity } = landscape;
	const locate = channelFrame(seed, sinuosity);
	const profile = valleyProfile(seed, terraces, roughness);
	const carve = channelBed(seed, landscape);
	const grade =
		Math.min(course.maxGrade, relief / course.referenceLength) +
		course.dischargeGrade * Math.sqrt(runoff);
	return (x, z) => {
		const { downstream, across, offset, forward } = locate(x, z);
		const datum = relief * course.datumShare - grade * downstream;
		const plain = relief === 0 ? datum : datum + relief * profile(x, z, across, offset);
		if (runoff === 0) return { height: plain, level: sea ?? plain };
		const stage = datum - riverbed.freeboard;
		const distance = Math.abs(across - offset) * forward;
		const height = carve(x, z, distance, plain, stage);
		return { height, level: Math.max(stage, sea ?? stage) };
	};
}

/** Rotates world meters into flow coordinates and shifts the entire valley with the guide. */
function channelFrame(seed: number, sinuosity: number) {
	const draw = rng(seed, 'river-course');
	const bearing = lerp(-course.bearingLimit, course.bearingLimit, draw());
	const cosine = Math.cos(bearing);
	const sine = Math.sin(bearing);
	const arcLength = lerp(...course.arcRange, draw());
	const guide = sineMeander(arcLength, 1 + course.excess * sinuosity, course.turn * draw());
	const drift = simplex2d(hashSeed(seed, 'terrain', 'drift'));
	return (x: number, z: number) => {
		const downstream = z * cosine + x * sine;
		const displacement = course.drift * drift(downstream / course.wavelength, 0);
		const across = x * cosine - z * sine - displacement;
		const { offset, forward } = guide(downstream);
		return { downstream, across, offset, forward };
	};
}

/** Scales channel width, incision and abandoned side channels by the square root of runoff. */
function channelBed(seed: number, { roughness, relief, runoff }: Landscape) {
	const flow = Math.sqrt(runoff);
	const halfWidth = riverbed.baseWidth + riverbed.widthGain * flow;
	const depth = riverbed.baseDepth + riverbed.depthGain * flow;
	const hollow = simplex2d(hashSeed(seed, 'terrain', 'swales'));
	const depression = Math.min(relief, riverbed.hollowDepth) * roughness * flow;
	return (x: number, z: number, distance: number, plain: number, stage: number) => {
		const bank = smoothstep(distance / halfWidth, ...riverbed.bank);
		const noise = hollow(x / riverbed.hollowScale, z / riverbed.hollowScale);
		const basin = depression * smoothstep(noise, riverbed.hollowThreshold, 1);
		return lerp(stage - depth, plain - basin, bank);
	};
}
