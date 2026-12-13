/** Evaluates the fixed world-space valley and its migrating river independently of window size. */

import { lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { hashSeed, rng } from '../seeded-random.ts';
import { simplex2d } from './noise-simplex-2d.ts';
import { channelBed, riverShape } from './river-channel.ts';
import type { TerrainInputs } from './terrain-inputs.ts';
import { valleyProfile } from './valley-profile.ts';
import { sineMeander } from './water-sine-meander.ts';

export interface ChannelSite {
	/** Station and signed distance from the fixed guide in meters. */
	readonly downstream: number;
	readonly distance: number;
	/** Static guide displacement in meters, excluding drift. */
	readonly offset: number;
	/** Confinement between opposing valley walls in [0, 1]. */
	readonly gorge: number;
	/** Uncut ground and river stage in meters before sea backwater. */
	readonly ground: number;
	readonly stage: number;
}

interface Elevations {
	/** Ground elevation in meters. */
	readonly height: number;
	/** Water elevation in meters, equal to ground when all sources are off. */
	readonly level: number;
	/** Fixed inputs retained only where migration can change the bed. */
	readonly site?: ChannelSite;
}

export interface TerrainField {
	/** Downstream phase shift in meters at an absolute scene step. */
	readonly shift: (step: number) => number;
	/** Samples the fixed valley in world meters. */
	readonly evaluate: (x: number, z: number) => Elevations;
	/** Replaces the ground at a moving site for an absolute phase in meters. */
	readonly migrate: (site: ChannelSite, shift: number) => number;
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
	dischargeGrade: 0.002, // m/m
	freeboard: 1.4 // meters above the channel water level
} as const;

/** Downstream meters per step, lateral limit and probe distances in meters, gorge retention ratio. */
const migration = {
	speed: 0.25,
	limit: 12,
	probe: 102,
	rise: [2, 9], // wall rise in meters from open floodplain to confined gorge
	gorgeMobility: 0.35
} as const;

/** Side-basin scale and depth in meters, threshold in noise units. */
const hollows = { scale: 112, depth: 4.5, threshold: 0.46 } as const;

/** Prepares the calibrated guide, valley walls and runoff profile once per structural edit. */
export function terrainField(inputs: TerrainInputs, seed: number): TerrainField {
	const { relief, terraces, roughness, runoff, sea } = inputs;
	const { cosine, sine, guide, speed, grade, carve, corridor } = channelFrame(seed, inputs);
	const drift = simplex2d(hashSeed(seed, 'terrain', 'drift'));
	const profile = valleyProfile(seed, terraces, roughness);
	const gorgeAt = wallProbes(profile, cosine, sine, relief);
	const basin = sideBasins(seed, relief, roughness * Math.sqrt(runoff));
	function evaluate(x: number, z: number): Elevations {
		const downstream = z * cosine + x * sine;
		const displacement = course.drift * drift(downstream / course.wavelength, 0);
		const across = x * cosine - z * sine - displacement;
		const fixed = guide.sample(downstream);
		const datum = relief * course.datumShare - grade * downstream;
		const plain = relief ? datum + relief * profile(x, z, across, fixed.offset) : datum;
		if (!runoff) return { height: plain, level: sea ?? plain };
		const stage = datum - course.freeboard;
		const level = Math.max(stage, sea ?? stage);
		const ground = plain - basin(x, z);
		const distance = across - fixed.offset;
		if (Math.abs(distance) > corridor) return { height: ground, level };
		const gorge = relief ? gorgeAt(x, z, distance, fixed.offset) : 0;
		if (!speed) return { height: carve(downstream, distance, fixed, gorge, ground, stage), level };
		const site = { downstream, distance, offset: fixed.offset, gorge, ground, stage };
		return { height: ground, level, site };
	}
	function migrate(site: ChannelSite, shift: number): number {
		const { downstream, distance, offset, gorge, ground, stage } = site;
		const active = guide.sample(downstream - shift);
		const limit = migration.limit * lerp(1, migration.gorgeMobility, gorge);
		const move = limit * Math.tanh((active.offset - offset) / limit);
		return carve(downstream, distance - move, active, gorge, ground, stage);
	}
	return { shift: (step) => (speed * step) % guide.period, evaluate, migrate };
}

/** Retains the original bearing, arc and phase draw order for every pattern. */
function channelFrame(seed: number, inputs: TerrainInputs) {
	const { sinuosity, mobility, runoff, relief } = inputs;
	const shape = riverShape(seed, inputs);
	const flow = Math.sqrt(runoff);
	const draw = rng(seed, 'river-course');
	const bearing = lerp(-course.bearingLimit, course.bearingLimit, draw());
	const arcLength = lerp(...course.arcRange, draw());
	const ratio = 1 + course.excess * sinuosity * shape.strength;
	const guide = sineMeander(arcLength, ratio, course.turn * draw(), shape);
	const { reach, carve } = channelBed(seed, flow, shape.split);
	const grade =
		Math.min(course.maxGrade, relief / course.referenceLength) + course.dischargeGrade * flow;
	const speed = runoff && sinuosity && shape.strength ? migration.speed * mobility : 0;
	const corridor = migration.limit + reach / guide.minForward;
	return {
		cosine: Math.cos(bearing),
		sine: Math.sin(bearing),
		guide,
		speed,
		grade,
		carve,
		corridor
	};
}

/** Samples the uncut valley at the fixed guide and on both sides along the rotated cross axis. */
function wallProbes(
	profile: ReturnType<typeof valleyProfile>,
	cosine: number,
	sine: number,
	relief: number
) {
	const { probe, rise } = migration;
	const deltaX = cosine * probe;
	const deltaZ = -sine * probe;
	return (x: number, z: number, distance: number, offset: number) => {
		const centerX = x - distance * cosine;
		const centerZ = z + distance * sine;
		const center = profile(centerX, centerZ, offset, offset);
		const left = profile(centerX - deltaX, centerZ - deltaZ, offset - probe, offset);
		const right = profile(centerX + deltaX, centerZ + deltaZ, offset + probe, offset);
		return smoothstep(relief * (Math.min(left, right) - center), ...rise);
	};
}

/** Keeps the existing shallow side basins stationary as the channel migrates. */
function sideBasins(seed: number, relief: number, strength: number) {
	const hollow = simplex2d(hashSeed(seed, 'terrain', 'swales'));
	const depth = Math.min(relief, hollows.depth) * strength;
	return (x: number, z: number) => {
		const noise = hollow(x / hollows.scale, z / hollows.scale);
		return depth * smoothstep(noise, hollows.threshold, 1);
	};
}
