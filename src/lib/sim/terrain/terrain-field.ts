/** Evaluates the fixed world-space valley and its migrating river independently of window size. */

import { lerp } from 'three/src/math/MathUtils.js';
import { rng } from '../seeded-random.ts';
import { channelBed, riverShape } from './river-channel.ts';
import type { TerrainInputs } from './terrain-inputs.ts';
import { valleyCourse } from './valley-course.ts';
import { valleyProfile } from './valley-profile.ts';
import { type ChannelSection, sineMeander } from './water-sine-meander.ts';

export interface ChannelSite {
	/** Station and signed distance from the fixed guide in meters. */
	readonly downstream: number;
	readonly distance: number;
	/** Retained guide displacement in meters after confinement and sway, excluding drift. */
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

/** Calibrated arc lengths in meters, bearing in radians and excess length ratio. */
const course = {
	arcRange: [310, 380],
	bearingLimit: 0.32,
	turn: 2 * Math.PI,
	excess: 0.32,
	freeboard: 1.4, // meters above the channel water level
	gorgeFreedom: 0.2, // lateral excursion retained in a confined reach
	swayLength: 1170, // ≈ 3.4 mean arc lengths between bend-train peaks (m)
	calm: 0.35 // minimum retained bend amplitude in calmer reaches
} as const;

/** Downstream meters per step, lateral limit in meters and gorge retention ratio. */
const migration = { speed: 0.25, limit: 12, gorgeMobility: 0.35 } as const;

/** Prepares the calibrated guide and stationary cross sections once per structural edit. */
export function terrainField(inputs: TerrainInputs, seed: number): TerrainField {
	const { relief, terraces, roughness, runoff, sea } = inputs;
	const { cosine, sine, guide, speed, carve, corridor } = channelFrame(seed, inputs);
	const sectionAt = valleyCourse(seed);
	const profile = valleyProfile(seed, terraces, roughness);
	const swayPhase = course.turn * rng(seed, 'river-sway')();
	/** Samples the fixed valley and records the sites where the channel can migrate. */
	function evaluate(x: number, z: number): Elevations {
		const downstream = z * cosine + x * sine;
		const section = sectionAt(downstream, x * cosine - z * sine);
		const ground = relief ? relief * profile(x, z, section) : 0;
		if (!runoff) return { height: ground, level: sea ?? ground };
		const stage = relief * section.floor - course.freeboard;
		const level = Math.max(stage, sea ?? stage);
		const gorge = relief ? section.gorge : 0;
		const fixed = confinedSample(guide.sample(downstream), freedom(gorge, downstream, swayPhase));
		const { offset } = fixed;
		const distance = section.across - offset;
		if (Math.abs(distance) > corridor) return { height: ground, level };
		if (!speed) return { height: carve(downstream, distance, fixed, gorge, ground, stage), level };
		return { height: ground, level, site: { downstream, distance, offset, gorge, ground, stage } };
	}
	/** Moves the channel within the freedom of its fixed valley station. */
	function migrate(site: ChannelSite, shift: number): number {
		const { downstream, distance, offset, gorge, ground, stage } = site;
		const active = confinedSample(
			guide.sample(downstream - shift),
			freedom(gorge, downstream, swayPhase)
		);
		const limit = migration.limit * lerp(1, migration.gorgeMobility, gorge);
		const move = limit * Math.tanh((active.offset - offset) / limit);
		return carve(downstream, distance - move, active, gorge, ground, stage);
	}
	return { shift: (step) => (speed * step) % guide.period, evaluate, migrate };
}

/** Scales offset, exact tangent cosine and curvature (linear in scale, exact at apexes). */
function confinedSample(sample: ChannelSection, scale: number): ChannelSection {
	const slopeSquared = Math.max(0, 1 / (sample.forward * sample.forward) - 1);
	return {
		offset: sample.offset * scale,
		forward: 1 / Math.sqrt(1 + scale * scale * slopeSquared),
		kappaGuide: sample.kappaGuide * scale
	};
}

/** Scales bend amplitude by confinement and a seeded envelope fixed to the valley station. */
function freedom(gorge: number, downstream: number, swayPhase: number): number {
	const angle = (course.turn * downstream) / course.swayLength + swayPhase;
	const sway = lerp(course.calm, 1, (1 + Math.cos(angle)) / 2);
	return lerp(1, course.gorgeFreedom, gorge) * sway;
}

/** Retains the original bearing, arc and phase draw order for every pattern. */
function channelFrame(seed: number, inputs: TerrainInputs) {
	const { sinuosity, mobility, runoff } = inputs;
	const shape = riverShape(seed, inputs);
	const flow = Math.sqrt(runoff);
	const draw = rng(seed, 'river-course');
	const bearing = lerp(-course.bearingLimit, course.bearingLimit, draw());
	const arcLength = lerp(...course.arcRange, draw());
	const ratio = runoff ? 1 + course.excess * sinuosity * shape.strength : 1;
	const guide = sineMeander(arcLength, ratio, course.turn * draw(), shape);
	const { reach, carve } = channelBed(seed, flow, shape.split);
	const speed = ratio > 1 ? migration.speed * mobility : 0;
	const corridor = (speed ? migration.limit : 0) + reach / guide.minForward;
	return {
		cosine: Math.cos(bearing),
		sine: Math.sin(bearing),
		guide,
		speed,
		carve,
		corridor
	};
}
