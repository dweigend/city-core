/** Masonry balconies of the brick wave: corbelled courses, an S-curved crest and carved openings. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, trace } from '../core/eco-curve.ts';
import { clamp, rollOf } from '../core/eco-layout.ts';
import type { Section } from '../core/eco-surface.ts';
import { CORBEL, planWaveBay, type WaveBay, type WaveFrame } from './brick-wave-contour.ts';
import { carveOpening, shadeOpening } from './brick-wave-openings.ts';
import { buildDrape } from './brick-wave-planting.ts';
import type { ZoneRun } from './brick-wave-zones.ts';

/** `matMeta.z` of terracotta masonry. */
const TERRACOTTA = 0.5;
const THICKNESS = 0.3;

/** Builds the masonry of a run with its openings and planting. */
export function buildMasonry(frame: WaveFrame, run: ZoneRun): void {
	const { context, opaque, detail } = frame;
	const { storey, x0, x1 } = run;
	const waves = run.bays.map((bay) => planWaveBay(frame, bay, storey));
	const columnsOf = (wave: WaveBay) =>
		sectionsOf(wave, detail.sections).map((x) => clamp(x, x0, x1));
	const waveAt = (x: number) => waves.find(({ bay }) => x <= bay.x1) ?? waves[waves.length - 1];
	const columns = waves.flatMap((wave, i) => columnsOf(wave).slice(i === 0 ? 0 : 1));
	const { courses } = detail;
	const [section, front] = context.lod === 0 ? [corbelled, 2 * courses] : [solidBlock, 1];
	// The front has its own openings, and the thermal wall covers the back.
	const roles = section(waves[0], x0, frame).map((_, i, { length }) =>
		i === front || i === length - 1 ? null : MaterialRole.accent
	);
	opaque.paint(0.45, TERRACOTTA, 0.9);
	opaque.sweep(roles, columns, (x) => section(waveAt(x), x, frame));
	for (const wave of waves) buildFront(frame, run, wave, columnsOf(wave));
}

/** Wall positions of the cross-sections, with one on either end of an opening. */
function sectionsOf({ bay, opening }: WaveBay, count: number): number[] {
	if (opening === null) return trace(count, (t) => bay.x0 + t * bay.width);
	const { x, half } = opening;
	return [bay.x0, ...trace(count - 2, (t) => x + half * (2 * t - 1)), bay.x1];
}

/** Balcony section: stepped soffit, front, crest, inner face and floor; the wall covers the back. */
function corbelled(
	{ root, foot, floor, top, front }: WaveBay,
	x: number,
	{ inset, detail: { courses } }: WaveFrame
): Section {
	const [face, inner] = [front(x), front(x) - THICKNESS];
	const steps = Array.from({ length: courses }, (_, i): Section => {
		// Lower courses step out farther, so the soffit swells like a shell.
		const z = -inset + (face + inset) * Math.sqrt((i + 1) / courses);
		const y = root + (i * CORBEL) / courses;
		return [
			[z, y],
			[z, i + 1 < courses ? y + CORBEL / courses : foot]
		];
	}).flat();
	const crest: Section = [
		[face, top(x)],
		[inner, top(x)]
	];
	return [[-inset, root], ...steps, ...crest, [inner, floor], [-inset, floor]];
}

/** Coarse section without a balcony: slanted soffit, front and a slightly falling top. */
function solidBlock({ root, foot, top, front }: WaveBay, x: number, { inset }: WaveFrame): Section {
	const [face, y] = [front(x), top(x)];
	return [
		[-inset, root],
		[face, foot],
		[face, y],
		[-inset, y - 0.02]
	];
}

/** Smooth front of one bay: carved around the opening of a crest, planted along a dip. */
function buildFront(
	frame: WaveFrame,
	{ storey }: ZoneRun,
	wave: WaveBay,
	columns: readonly number[]
): void {
	const { context, opaque, tier } = frame;
	const { bay, foot, top, front, opening } = wave;
	opaque.paint(0.58, TERRACOTTA, 0.95);
	if (opening !== null && context.lod === 0) {
		carveOpening(frame, wave, opening, columns);
		return;
	}
	const row = (y: (x: number) => number) => columns.map((x): Point => [x, y(x), front(x)]);
	opaque.loft(MaterialRole.accent, [row(() => foot), row(top)]);
	if (opening !== null) {
		shadeOpening(frame, wave, opening);
		return;
	}
	const { greenery } = context.params;
	if (rollOf(tier, 'planter', `${bay.key}/${storey.index}`) >= 0.35 + greenery * 0.8) return;
	if (greenery > 0) buildDrape(opaque, bay, { top, front, lushness: greenery });
}
