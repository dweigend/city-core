/** Openings carved into the crests of the brick wave: diamond jaali spandrels and deep eye windows. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, trace } from '../core/eco-curve.ts';
import { gradedAt } from '../core/eco-frame.ts';
import { rollOf } from '../core/eco-layout.ts';
import type { WaveBay, WaveFrame, WaveOpening } from './brick-wave-contour.ts';

/** `matMeta.z` of terracotta masonry. */
const TERRACOTTA = 0.5;
/** Depth of the porous spandrels and of the eye windows. */
const RECESS = { jaali: 0.17, eye: 0.26 } as const;
/** Height of a stud over its width; staggered rows overlap by half. */
const STUD_RATIO = 0.75;

/**
 * Builds the front of a crest around its opening, then the recess. The first and the last of the
 * `columns` lie on the bay borders, all others across the opening.
 */
export function carveOpening(
	frame: WaveFrame,
	wave: WaveBay,
	opening: WaveOpening,
	columns: readonly number[]
): void {
	const { opaque } = frame;
	const { foot, top, front } = wave;
	const inside = columns.slice(1, -1);
	const [first, last] = [inside[0], inside[inside.length - 1]];
	const joint = (x: number) => (opening.low(x) + opening.high(x)) / 2;
	const place = (x: number, y: number, depth = 0): Point => [x, y, front(x) - depth];
	const ends = [place(columns[0], joint(first)), place(columns[columns.length - 1], joint(last))];
	const edge = (y: (x: number) => number) => [
		ends[0],
		...inside.map((x) => place(x, y(x))),
		ends[1]
	];
	const role = MaterialRole.accent;
	opaque.loft(role, [columns.map((x) => place(x, foot)), edge(opening.low)]);
	opaque.loft(role, [edge(opening.high), columns.map((x) => place(x, top(x)))]);
	// Both strips meet at the bay borders; triangles close the blunt ends of the opening.
	const jamb = (x: number) => [place(x, opening.low(x)), place(x, opening.high(x))] as const;
	const [[a, b], [c, d]] = [jamb(first), jamb(last)];
	opaque.quad(role, ...ends[0], ...a, ...b);
	opaque.quad(role, ...ends[1], ...d, ...c);
	buildRecess(frame, wave, opening, inside);
}

/** Dark field in the shape of an opening just in front of a closed crest. */
export function shadeOpening(
	{ opaque, detail }: WaveFrame,
	{ front }: WaveBay,
	{ x, half, low, high }: WaveOpening
): void {
	const count = detail.sections > 3 ? 2 : 1;
	const columns = trace(count, (t) => x + half * (2 * t - 1));
	const line = (y: (x: number) => number) =>
		columns.map((position): Point => [position, y(position), front(position) + 0.02]);
	opaque.paint(0.4, 0.1, 0.35);
	opaque.loft(MaterialRole.spandrel, [line(low), line(high)]);
}

/** Reveal of an opening with its porous screen or its pane. */
function buildRecess(
	frame: WaveFrame,
	{ front, bay }: WaveBay,
	opening: WaveOpening,
	columns: readonly number[]
): void {
	const { opaque, glass, tier } = frame;
	const { kind, low, high } = opening;
	const line = (y: (x: number) => number, depth: number) =>
		columns.map((x): Point => [x, y(x), front(x) - depth]);
	const loop = (depth: number) => {
		const lower = line(low, depth);
		return [...lower, ...line(high, depth).toReversed(), lower[0]];
	};
	const depth = RECESS[kind];
	opaque.paint(0.3, TERRACOTTA, 0.7);
	opaque.loft(MaterialRole.accent, [loop(0), loop(depth)], true);
	if (kind === 'eye') {
		glass.paint(rollOf(tier, 'eye-light', `${bay.key}/${low(bay.x).toFixed(1)}`), 0.2, 0.75);
		glass.loft(MaterialRole.glass, [line(low, depth), line(high, depth)]);
		return;
	}
	opaque.paint(0.2, 0.1, 0.3);
	opaque.loft(MaterialRole.spandrel, [line(low, depth), line(high, depth)]);
	buildStuds(frame, opening, (x) => front(x) - depth);
}

/** Bricks set on their corners: a staggered field of diamonds in front of the dark joint. */
function buildStuds(
	frame: WaveFrame,
	{ x: center, half, low, high }: WaveOpening,
	depthAt: (x: number) => number
): void {
	const { context, opaque, detail } = frame;
	const [base, height] = [low(center), high(center) - low(center)];
	const target = Math.sqrt((half * height * 2) / (detail.studs * STUD_RATIO * 0.5));
	const columns = Math.max(2, Math.round((2 * half) / target));
	const pitch = (2 * half) / columns;
	const rows = Math.max(2, Math.round((2 * height) / (pitch * STUD_RATIO)) - 1);
	const step = height / (rows + 1);
	for (let i = 0; i < rows * columns; i++) {
		const row = Math.floor(i / columns);
		const y = base + (row + 1) * step;
		const x = center - half + ((i % columns) + (row % 2 === 0 ? 0.25 : 0.75)) * pitch;
		if (y < low(x) + step * 0.5 || y > high(x) - step * 0.5) continue;
		const open = gradedAt(frame, context.params.activity, [x, y]);
		const size = 0.5 * pitch * (1 - 0.35 * open);
		opaque.paint(row % 2 === 0 ? 0.75 : 0.5, TERRACOTTA, 0.95);
		buildStud(frame, [x, y, depthAt(x)], [size, size * STUD_RATIO]);
	}
}

/** Pyramid whose base is buried in the back of the recess. */
function buildStud(
	{ opaque }: WaveFrame,
	[x, y, z]: Point,
	[half, rise]: readonly [number, number]
): void {
	const tip: Point = [x, y, z + RECESS.jaali - 0.02];
	const corners: Point[] = [
		[x, y - rise, z - 0.02],
		[x + half, y, z - 0.02],
		[x, y + rise, z - 0.02],
		[x - half, y, z - 0.02]
	];
	corners.forEach((corner, i) => {
		opaque.quad(MaterialRole.accent, ...corner, ...corners[(i + 1) % 4], ...tip);
	});
}
