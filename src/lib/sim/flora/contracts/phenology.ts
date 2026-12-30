/**
 * Evaluates the circular year of a species and packs the species table for shaders (A8).
 * The GPU mirrors these curves; day 0 and day 365 match without a jump.
 */

import { euclideanModulo, lerp, smoothstep } from 'three/src/math/MathUtils.js';
import type { Vec3 } from '../../ports.ts';
import { SPECIES_LIST } from './species-catalog.ts';
import type { PhenologyCalendar, SpeciesTraits } from './species-types.ts';

/** Number of `vec4` rows per species in the packed table. */
export const SPECIES_LUT_ROWS = 8;

/** Seasonal weights in [0, 1] and foliage color of one species on one day. */
export interface PhenologySample {
	/** Summer pigment; eases back to spring over the dormant season. */
	readonly flush: number;
	readonly turn: number;
	readonly drop: number;
	/** Foliage scale; stays 1 for evergreens. */
	readonly leafVisibility: number;
	readonly budWeight: number;
	readonly bloomWeight: number;
	readonly fruitWeight: number;
	readonly ripeWeight: number;
	/** Linear RGB blend of the four seasonal pigments. */
	readonly foliageRgb: Vec3;
}

interface FoliageWeights {
	readonly active: number;
	readonly flush: number;
	readonly turn: number;
	readonly drop: number;
}

const YEAR = 365;
/** Days after a ramp start from which the ramp counts as not started. */
const RAMP_MEMORY = 250;

/** Evaluates the phenology of a species on a day of the year. */
export function evaluatePhenology(species: SpeciesTraits, dayOfYear: number): PhenologySample {
	const day = euclideanModulo(dayOfYear, YEAR);
	const { calendar } = species;
	const foliage = foliageWeights(day, calendar);
	const { flush, turn, drop } = foliage;
	const { budDay, bloomDay, bloomEnd, fruitDay, ripeDay, fruitEnd } = calendar;
	const blossom = circularWindow(day, budDay, bloomDay, bloomEnd - 10, 10);
	const open = circularRamp(day, budDay, bloomDay);
	const fruitWeight = circularWindow(day, fruitDay, ripeDay, fruitEnd - 18, 18);
	return {
		flush,
		turn,
		drop,
		leafVisibility: lerp(foliage.active, 1, species.evergreen),
		budWeight: blossom * (1 - open),
		bloomWeight: blossom * open,
		fruitWeight,
		ripeWeight: fruitWeight * circularRamp(day, fruitDay, ripeDay),
		foliageRgb: blendFoliage(species, foliage)
	};
}

/** Packs all species into rows of colors, calendar days and cluster scales. */
export function packSpeciesLut(): Float32Array {
	return new Float32Array(SPECIES_LIST.flatMap(speciesRows));
}

/** Converts a 24-bit sRGB color to linear RGB. */
function hexToLinearRgb(hex: number): Vec3 {
	return [
		linearChannel(((hex >> 16) & 0xff) / 255),
		linearChannel(((hex >> 8) & 0xff) / 255),
		linearChannel((hex & 0xff) / 255)
	];
}

/** Smooth rise from 0 at `start` to 1 at `end` on the circular year. */
function circularRamp(day: number, start: number, end: number): number {
	const span = euclideanModulo(end - start, YEAR);
	const elapsed = euclideanModulo(day - start, YEAR);
	if (span === 0) return 1;
	return elapsed > RAMP_MEMORY ? 0 : smoothstep(elapsed, 0, span);
}

/** Smooth window that rises over `[riseStart, riseEnd]` and falls over `fallSpan` days. */
function circularWindow(
	day: number,
	riseStart: number,
	riseEnd: number,
	fallStart: number,
	fallSpan: number
): number {
	const total = euclideanModulo(fallStart + fallSpan - riseStart, YEAR);
	const elapsed = euclideanModulo(day - riseStart, YEAR);
	if (elapsed >= total) return 0;
	const riseSpan = Math.max(1, euclideanModulo(riseEnd - riseStart, YEAR));
	const fall = euclideanModulo(fallStart - riseStart, YEAR);
	return (
		smoothstep(elapsed, 0, riseSpan) * (1 - smoothstep(elapsed, fall, Math.max(fall + 1, total)))
	);
}

// The flush falls until the day before the next flush, so evergreen foliage never jumps in color.
function foliageWeights(day: number, calendar: PhenologyCalendar): FoliageWeights {
	const { flushDay, greenDay, turnDay, dropDay, dropSpan } = calendar;
	const dormancy = euclideanModulo(flushDay - dropDay, YEAR) - 1;
	const dropEnd = dropDay + dropSpan;
	return {
		active: circularWindow(day, flushDay, greenDay, dropDay, dropSpan),
		flush: circularWindow(day, flushDay, greenDay, dropDay, dormancy),
		turn: circularWindow(day, turnDay, dropDay, dropEnd, 20),
		drop: circularWindow(day, dropDay, dropEnd, flushDay - 10, 10)
	};
}

function blendFoliage(
	{ pigments, evergreen }: SpeciesTraits,
	{ active, flush, turn, drop }: FoliageWeights
): Vec3 {
	const spring = hexToLinearRgb(pigments.springHex);
	const green = mixRgb(spring, hexToLinearRgb(pigments.summerHex), flush);
	const autumn = turn * (1 - evergreen * (1 - pigments.evergreenTint));
	const turned = mixRgb(green, hexToLinearRgb(pigments.autumnHex), autumn);
	const winter = Math.max(1 - active, drop * 0.65) * (1 - evergreen * 0.7);
	return mixRgb(turned, hexToLinearRgb(pigments.winterHex), winter);
}

function speciesRows({ calendar, pigments }: SpeciesTraits): number[] {
	const { budDay, bloomDay, fruitDay, ripeDay, bloomEnd, fruitEnd, dropSpan } = calendar;
	return [
		...[...hexToLinearRgb(pigments.springHex), calendar.flushDay],
		...[...hexToLinearRgb(pigments.summerHex), calendar.greenDay],
		...[...hexToLinearRgb(pigments.autumnHex), calendar.turnDay],
		...[...hexToLinearRgb(pigments.winterHex), calendar.dropDay],
		...[budDay, bloomDay, fruitDay, ripeDay],
		...[bloomEnd, fruitEnd, dropSpan, pigments.evergreenTint],
		...[...hexToLinearRgb(pigments.flowerHex), pigments.flowerScale],
		...[...hexToLinearRgb(pigments.fruitHex), pigments.fruitScale]
	];
}

function mixRgb(a: Vec3, b: Vec3, t: number): Vec3 {
	return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function linearChannel(channel: number): number {
	return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}
