/** Divides a wall into rectangles of seeded proportions between ribs of one width. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { rng } from '../../../seeded-random.ts';
import type { WallPattern } from './pattern-types.ts';
import { ribbedHoles } from './ribbed-cells.ts';

/** Rectangle between four stations of a composition. */
interface Span {
	readonly left: number;
	readonly right: number;
	readonly low: number;
	readonly high: number;
}

/** Bays and giant orders that one composition covers in either direction. */
const COMPOSITION = 2;
/** Lines on which a composition may divide; the middle one is a bay axis and a storey line. */
const STATIONS = [0, 0.2, 0.5, 0.7, 1] as const;
const WHOLE: Span = { left: 0, right: STATIONS.length - 1, low: 0, high: STATIONS.length - 1 };
/** Largest span in station steps and the chance that a smaller one divides again. */
const MAX_STEPS = 4;
const DIVISION = 0.4;

/** Upright and level spans, composed anew for every two bays and two orders of the wall. */
export const mondrian: WallPattern = (chart, { bay, order, solid }) => {
	const { periodic, width, left, right, low, high, datum, floor, seed } = chart;
	const [start, end] = periodic ? [0, width] : [left, right];
	const columns = Math.max(1, Math.round((end - start) / (COMPOSITION * bay)));
	const size = new Vector2((end - start) / columns, COMPOSITION * order * floor);
	const first = Math.floor((low - datum) / size.y);
	const rows = Math.ceil((high - datum) / size.y) - first;
	const cells = Array.from({ length: columns * rows }, (_, i) => {
		const place = new Vector2(i % columns, first + Math.floor(i / columns));
		const spans = divide(WHOLE, rng(seed, `mondrian/${place.x}/${place.y}`));
		const corner = place.multiply(size).add(new Vector2(start, datum));
		return spans.map((span) => ({
			ring: corners(span).map((point) => point.multiply(size).add(corner)),
			rib: 1
		}));
	});
	return ribbedHoles(cells.flat(), solid, chart);
};

/** Cuts a span at a seeded station of its longer side until its parts are small enough. */
function divide(span: Span, draw: () => number): Span[] {
	const { left, right, low, high } = span;
	const [across, up] = [right - left, high - low];
	const steps = Math.max(across, up);
	if (steps === 1 || (across * up <= MAX_STEPS && draw() > DIVISION)) return [span];
	const cut = 1 + Math.floor(draw() * (steps - 1));
	const parts =
		across > up || (across === up && draw() < 0.5)
			? [
					{ ...span, right: left + cut },
					{ ...span, left: left + cut }
				]
			: [
					{ ...span, high: low + cut },
					{ ...span, low: low + cut }
				];
	return parts.flatMap((part) => divide(part, draw));
}

/** Counterclockwise corners of a span as shares of its composition. */
function corners({ left, right, low, high }: Span): Vector2[] {
	const [west, east, south, north] = [left, right, low, high].map((station) => STATIONS[station]);
	return [
		new Vector2(west, south),
		new Vector2(east, south),
		new Vector2(east, north),
		new Vector2(west, north)
	];
}
