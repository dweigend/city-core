/** Fits one or two active channels to the static valley and carves their shared bank profile. */

import { clamp, lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { hashSeed } from '../seeded-random.ts';
import type { TerrainInputs } from './terrain-inputs.ts';
import type { ChannelSection } from './water-sine-meander.ts';

interface RiverShape {
	/** Fraction of the requested excess arc length. */
	readonly strength: number;
	/** Relative cosine and signed sine weights of the third harmonic. */
	readonly skewCos: number;
	readonly skewSin: number;
	/** Maximum branch offset in channel half-widths. Zero keeps a single channel. */
	readonly split: number;
}

interface ChannelBed {
	/** Maximum reach in meters before projection and migration. */
	readonly reach: number;
	/** Ground elevation in meters after incision at the active guide. */
	readonly carve: (
		downstream: number,
		across: number,
		active: ChannelSection,
		gorge: number,
		plain: number,
		stage: number
	) => number;
}

/** Sinuosity multipliers, relative heading harmonics and branch separation in half-widths. */
const patterns = {
	meander: { strength: 1, skewCos: 0, skewSin: 0, split: 0 },
	bend: { strength: 0.6, skewCos: 0.08, skewSin: 0.12, split: 0 },
	braided: { strength: 0.35, skewCos: 0, skewSin: 0, split: 1.45 },
	straight: { strength: 0, skewCos: 0, skewSin: 0, split: 0 }
} as const;

/** Relief transition in meters. Equal shares within the open and confined pairs of patterns. */
const selection = {
	relief: [20, 120],
	openChance: [0.85, 0.15],
	half: 0.5,
	seedRange: 2 ** 32
} as const;

/** Channel half-width and depth in meters. Gorge retention and bank shape are unitless. */
const channel = {
	baseWidth: 5,
	widthGain: 8,
	baseDepth: 1,
	depthGain: 3,
	gorgeWidth: 0.8,
	bedEdge: 0.38, // normalized distance to the start of the bank
	bankEdge: 1.32,
	shoal: 0.7, // maximum fractional depth reduction on an inner bend
	flare: 0.55 // maximum fractional bank widening
} as const;

/** Island spacing in meters, golden-ratio² cluster period, flank floor and branch fractions. */
const islands = {
	spacing: 174,
	beat: 2.618,
	clusterFloor: 0.3, // widens cluster flanks; stays near onset so gaps remain single-thread
	onset: 0.25,
	width: 0.6,
	turn: 2 * Math.PI
} as const;

/** Resolves the shape once per landscape without consuming the river course's random stream. */
export function riverShape(seed: number, { riverPattern, relief }: TerrainInputs): RiverShape {
	const pattern = riverPattern === 'auto' ? choosePattern(seed, relief) : riverPattern;
	const shape = patterns[pattern];
	const sign = fraction(seed, 'bend-direction') < selection.half ? -1 : 1;
	return { ...shape, skewSin: sign * shape.skewSin } as const;
}

/** Prepares the runoff-dependent section. Distances and elevations are in meters. */
export function channelBed(seed: number, flow: number, split: number): ChannelBed {
	const phase = islands.turn * fraction(seed, 'island-phase');
	const halfWidth = channel.baseWidth + channel.widthGain * flow;
	const depth = channel.baseDepth + channel.depthGain * flow;
	// Upper bound before projection, including the widest inner bank and fully split branches.
	const reach = halfWidth * (split + channel.bankEdge * (1 + channel.flare));
	const carve: ChannelBed['carve'] = (downstream, across, active, gorge, plain, stage) => {
		const width = halfWidth * lerp(1, channel.gorgeWidth, gorge);
		const opening = split ? islandOpening(downstream, phase) : 0;
		const separation = split * width * opening;
		const scale = active.forward / (width * lerp(1, islands.width, opening));
		const turn = clamp(active.kappaGuide * width, -1, 1);
		const left = bankHeight((across + separation) * scale, turn, depth, plain, stage);
		if (!separation) return left;
		const right = bankHeight((across - separation) * scale, turn, depth, plain, stage);
		return Math.min(left, right);
	};
	return { reach, carve } as const;
}

/** Shallow valleys favor broad bends and islands, steep valleys favor single narrow courses. */
function choosePattern(seed: number, relief: number): keyof typeof patterns {
	const draw = fraction(seed, 'river-pattern');
	const open = lerp(...selection.openChance, smoothstep(relief, ...selection.relief));
	if (draw < open) return draw < open * selection.half ? 'braided' : 'bend';
	return draw < lerp(open, 1, selection.half) ? 'straight' : 'meander';
}

/** Maps an independent unsigned seed to [0, 1). */
function fraction(seed: number, key: string): number {
	return hashSeed(seed, 'terrain', key) / selection.seedRange;
}

/** Groups island openings into clusters separated by single-thread reaches. */
function islandOpening(downstream: number, phase: number): number {
	const angle = (islands.turn * downstream) / islands.spacing + phase;
	const cluster = lerp(islands.clusterFloor, 1, (1 + Math.cos(angle / islands.beat)) / 2);
	return smoothstep((cluster * (1 + Math.cos(angle))) / 2, islands.onset, 1);
}

/** Positive side means an inside shoal. The opposite bank cuts down more steeply. */
function bankHeight(
	distance: number,
	turn: number,
	depth: number,
	plain: number,
	stage: number
): number {
	const { shoal, bedEdge, bankEdge, flare } = channel;
	const side = turn * clamp(distance, -1, 1);
	const bed = stage - depth * (1 - shoal * side);
	const edge = bedEdge + (bankEdge - bedEdge) * (1 + flare * side);
	return lerp(bed, plain, smoothstep(Math.abs(distance), bedEdge, edge));
}
