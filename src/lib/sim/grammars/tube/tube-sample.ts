/** Seeded tube designs: one dominant voice leads and the other parameters support it. */

import { resolveSeed, rng } from '../../seeded-random.ts';
import { mix } from './core/vector-math.ts';
import type { TubePalette, TubeParams } from './tube-params.ts';

type Range = readonly [from: number, to: number];
type Slider = 'frame' | 'ducts' | 'skin' | 'transit' | 'cantilever' | 'bay';

/** Alternatives per slider; the gaps between the ranges keep muddled mixtures out. */
type Voice = Readonly<Record<Slider, readonly Range[]>> & {
	readonly palettes: readonly TubePalette[];
};

const NONE: Range = [0, 0];
const GLASS: Range = [0, 0.08];
const MILKY: Range = [0.38, 0.5];
const PLEATED: Range = [0.74, 0.86];
const DRUMS: Range = [0.22, 0.36];
const STAIRS: Range = [0.58, 0.7];
const ESCALATOR: Range = [0.92, 1];

const BRACED_CAGE: Voice = {
	frame: [[0.52, 0.68]],
	ducts: [[0.52, 0.68]],
	skin: [GLASS],
	transit: [ESCALATOR, ESCALATOR, STAIRS],
	cantilever: [[0.1, 0.35]],
	bay: [[3.6, 5]],
	palettes: ['pompidou', 'yellow-steel', 'monochrome']
};
const MEGA_BRACES: Voice = {
	frame: [[0.92, 1]],
	ducts: [
		[0.1, 0.32],
		[0.85, 0.95]
	],
	skin: [GLASS, GLASS, MILKY],
	transit: [NONE, NONE, ESCALATOR],
	cantilever: [[0.2, 0.36]],
	bay: [[4.4, 6]],
	palettes: ['pompidou', 'monochrome', 'ochre-steel', 'crimson']
};
const TRUNKS_ON_FLUTES: Voice = {
	frame: [NONE],
	ducts: [[0.88, 1]],
	skin: [MILKY],
	transit: [NONE, NONE, DRUMS],
	cantilever: [[0.2, 0.38]],
	bay: [[3.6, 5]],
	palettes: ['crimson', 'pompidou', 'ochre-steel']
};
const SERVICE_DRUMS: Voice = {
	frame: [NONE],
	ducts: [[0.6, 0.74]],
	skin: [GLASS, GLASS, PLEATED],
	transit: [DRUMS],
	cantilever: [[0.25, 0.38]],
	bay: [[3.8, 5]],
	palettes: ['monochrome', 'pompidou', 'yellow-steel']
};
const PLEATS_WITH_HAIRPINS: Voice = {
	frame: [NONE],
	ducts: [[0.74, 0.9]],
	skin: [PLEATED],
	transit: [STAIRS, STAIRS, NONE],
	cantilever: [
		[0.1, 0.3],
		[0.5, 0.65]
	],
	bay: [[3.6, 5]],
	palettes: ['industrial-navy', 'crimson', 'ochre-steel']
};
const FILLED_CAGE: Voice = {
	frame: [[0.62, 0.76]],
	ducts: [[0.04, 0.18]],
	skin: [MILKY, GLASS],
	transit: [STAIRS, STAIRS, DRUMS],
	cantilever: [[0.82, 1]],
	bay: [[4.2, 5.6]],
	palettes: ['yellow-steel', 'industrial-navy', 'crimson']
};
const COLOR_BAYS: Voice = {
	frame: [NONE],
	ducts: [
		[0.25, 0.4],
		[0.8, 0.92]
	],
	skin: [[0.92, 1]],
	transit: [STAIRS, NONE],
	cantilever: [[0.6, 1]],
	bay: [[3.2, 4.4]],
	palettes: ['pompidou', 'industrial-navy', 'yellow-steel', 'ochre-steel']
};
const PROJECTING_LOFTS: Voice = {
	frame: [[0.88, 1]],
	ducts: [[0.1, 0.3]],
	skin: [MILKY, PLEATED, GLASS],
	transit: [NONE, DRUMS],
	cantilever: [[0.65, 0.9]],
	bay: [[4.6, 6]],
	palettes: ['industrial-navy', 'ochre-steel', 'crimson', 'monochrome']
};

const VOICES = [
	BRACED_CAGE,
	MEGA_BRACES,
	TRUNKS_ON_FLUTES,
	SERVICE_DRUMS,
	PLEATS_WITH_HAIRPINS,
	FILLED_CAGE,
	COLOR_BAYS,
	PROJECTING_LOFTS
] as const;
/** Strides that visit all eight voices. */
const STRIDES = [1, 3, 5, 7] as const;
const FINISHES: readonly Range[] = [
	[0.15, 0.45],
	[0.6, 0.9]
];
const GLOWS: readonly Range[] = [[0.25, 0.7]];

/**
 * Rolls a complete coherent design. Eight consecutive seeds from a multiple of eight lead with
 * eight different voices.
 *
 * @param roll - Unsigned 32-bit integer; equal rolls give equal designs.
 * @throws RangeError for any other value.
 */
export function sampleTube(roll: number): TubeParams {
	if (typeof roll !== 'number')
		throw new RangeError('Tube roll must be an unsigned 32-bit integer');
	const seed = resolveSeed(roll);
	const random = rng(seed, 'tube-design');
	const pick = <T>(options: readonly T[]): T => options[Math.floor(random() * options.length)];
	const within = (ranges: readonly Range[]): number => {
		const [from, to] = pick(ranges);
		return Number(mix(from, to, random()).toFixed(2));
	};
	const { palettes, ...sliders } = VOICES[voiceIndex(seed)];
	// The order of these rolls is part of every sampled design.
	return {
		frame: within(sliders.frame),
		ducts: within(sliders.ducts),
		skin: within(sliders.skin),
		transit: within(sliders.transit),
		cantilever: within(sliders.cantilever),
		bay: within(sliders.bay),
		palette: pick(palettes),
		finish: within(FINISHES),
		glow: within(GLOWS)
	};
}

/** Shuffles the voices anew in every block of eight seeds. */
function voiceIndex(seed: number): number {
	const count = VOICES.length;
	const block = rng(Math.floor(seed / count), 'tube-voices');
	const start = Math.floor(block() * count);
	const stride = STRIDES[Math.floor(block() * STRIDES.length)];
	return (start + (seed % count) * stride) % count;
}
