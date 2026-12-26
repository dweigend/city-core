/** Plans golden-proportion openings, a grounded base, and the corner room. */

import { hashSeed } from '../../seeded-random.ts';
import type { FacadeLod } from '../facade/facade-types.ts';
import type { ChartRect as Rect, WallFrame } from './brutalist-frame.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { cornerRoom } from './monolith-corner.ts';

/** One carved void and its nominal throat depth in meters. */
export interface Opening extends Rect {
	readonly depth: number;
}

/** Adjacent openings joined around the end of the first wall. */
export interface Corner {
	readonly index: number;
	readonly first: Opening;
	readonly second: Opening;
}

/** One wall's openings and stable bay lighting coordinates. */
export interface WallPlan {
	readonly body: readonly Opening[];
	readonly ground: readonly Opening[];
	readonly bays: number;
	readonly seed: number;
}

/** Shared course elevations and participating wall plans for all three LODs. */
export interface MonolithPlan {
	readonly height: number;
	readonly floor: number;
	readonly datum: number;
	readonly crown: number;
	readonly transfer: number;
	readonly shoulder: number;
	readonly walls: readonly WallPlan[];
	readonly corner?: Corner;
}

/** A run of whole floors between the base and crown, in wall-local meters. */
export interface Floors {
	readonly start: number;
	readonly count: number;
	readonly pitch: number;
}

const PHI = (1 + Math.sqrt(5)) / 2;
const PIER = 1.8;
const MAX_PARTS = 5;
/** Chooses the same primary masses at every LOD; LOD 2 keeps only the tallest slit per wall. */
export function planMonolith(
	frames: readonly WallFrame[],
	height: number,
	floor: number,
	datum: number,
	design: BrutalistParams,
	seed: number,
	lod: FacadeLod
): MonolithPlan {
	const crown = Math.max(height * 0.42, height - design.crown);
	const transfer = Math.min(Math.max(0.3, floor - 0.08), crown * 0.58);
	const shoulder = Math.max(transfer * 0.42, transfer - 1.12);
	const first = datum + Math.ceil((transfer + 0.08 - datum) / floor) * floor;
	const floors = { start: first, count: Math.floor((crown - 0.18 - first) / floor), pitch: floor };
	const corner = cornerRoom(frames, design, floors);
	const walls = frames.map((frame, i): WallPlan => {
		const wallSeed = hashSeed(seed, 'monolith-wall', frame.key);
		const bays = frame.party
			? 0
			: Math.max(2, 2 * Math.round((frame.width - 2 * PIER) / design.bay / 2));
		if (frame.party) return { body: [], ground: [], bays, seed: wallSeed };
		const bounds = freeSpan(frame.width, i, frames.length, corner);
		const body = bodyOpenings(bounds, frame, bays, floors, design, wallSeed);
		const ground = baseOpenings(frame, shoulder, design.base, lod);
		return { body: lod === 2 ? tallest(body) : body, ground, bays, seed: wallSeed };
	});
	return { height, floor, datum, crown, transfer, shoulder, walls, corner };
}

function freeSpan(
	width: number,
	i: number,
	count: number,
	corner?: Corner
): readonly [number, number] {
	const pier = Math.min(PIER, width * 0.22);
	if (i === corner?.index) return [pier, corner.first.left - 0.95];
	if (corner && i === (corner.index + 1) % count) return [corner.second.right + 0.95, width - pier];
	return [pier, width - pier];
}

function bodyOpenings(
	[left, right]: readonly [number, number],
	frame: WallFrame,
	bays: number,
	floors: Floors,
	design: BrutalistParams,
	seed: number
): Opening[] {
	const width = right - left;
	if (width < 0.7 || frame.clearance < 0.25 || floors.count < 1) return [];
	const count = Math.max(2, Math.round(width / (frame.width / bays)));
	const parts = goldenParts(count, floors.count, design.order, seed);
	return parts
		.map((part, i): Opening => {
			const available = part.high - part.low;
			const storeys = Math.min(available, Math.max(design.order, i === 0 ? 3 : 2));
			const head = part.low + storeys + ((i + 1) % 2) * (available - storeys);
			const rise = head / floors.count - 0.5;
			const pitch = width / count;
			const center = left + ((part.left + part.right) * pitch) / 2;
			const half = ((part.right - part.left) * pitch) / 2;
			const share = Math.min(
				0.82,
				(1 - design.solid) * (i === 0 ? 2.1 : 1.25) * (1 + 0.5 * design.gradient * rise)
			);
			const span = Math.min(half * share, half - 0.105);
			return {
				left: center - span,
				right: center + span,
				low: floors.start + (head - storeys) * floors.pitch,
				high: floors.start + head * floors.pitch,
				depth: Math.min(frame.clearance * 0.4, design.depth * (i === 0 ? 1 : 0.77))
			};
		})
		.filter((opening) => opening.right - opening.left >= 0.24);
}

function goldenParts(width: number, height: number, order: number, seed: number): Rect[] {
	const parts: Rect[] = [];
	let tail: Rect = { left: 0, right: width, low: 0, high: height };
	for (let i = 0; i < MAX_PARTS - 1; i++) {
		const split = goldenSplit(tail, Math.max(2, order), ((seed >>> i) & 1) !== 0);
		if (!split) break;
		const [head, next] = split;
		if (parts.some((part) => equalSize(part, head) || equalSize(part, next))) break;
		if (equalSize(head, next) && i > 0) break;
		parts.push(head);
		tail = next;
	}
	return [...parts, tail];
}

function goldenSplit(rect: Rect, minimum: number, flip: boolean): [Rect, Rect] | undefined {
	const width = rect.right - rect.left;
	const height = rect.high - rect.low;
	if (height >= 2 * minimum + 1 && height > width) {
		const split =
			rect.low + Math.max(minimum, Math.min(height - minimum - 1, Math.round(height / PHI)));
		return [
			{ ...rect, high: split },
			{ ...rect, low: split + 1 }
		];
	}
	if (width < 2) return;
	const length = width === 2 ? width / PHI : Math.min(width - 1, Math.round(width / PHI));
	const split = rect.left + (flip ? width - length : length);
	const first = { ...rect, right: split };
	const second = { ...rect, left: split };
	return flip ? [second, first] : [first, second];
}

function equalSize(first: Rect, second: Rect): boolean {
	return (
		first.right - first.left === second.right - second.left &&
		first.high - first.low === second.high - second.low
	);
}

function tallest(openings: readonly Opening[]): Opening[] {
	if (!openings.length) return [];
	return [
		openings.reduce((best, opening) =>
			opening.high - opening.low > best.high - best.low ? opening : best
		)
	];
}

function baseOpenings(
	frame: WallFrame,
	shoulder: number,
	base: BrutalistParams['base'],
	lod: FacadeLod
): Opening[] {
	if (base === 'battered' || shoulder < 0.65 || frame.width < 5 || frame.clearance < 0.25)
		return [];
	const span = frame.width - 2 * PIER;
	const arcade = base === 'arcade';
	const count = Math.max(1, Math.min(lod === 2 ? 1 : 24, Math.floor(span / (arcade ? 6 : 4.2))));
	const pitch = span / count;
	const halfPier = Math.min(pitch * 0.3, arcade ? 0.775 : 0.55);
	return Array.from({ length: count }, (_, i) => ({
		left: PIER + i * pitch + halfPier,
		right: PIER + (i + 1) * pitch - halfPier,
		low: 0.27,
		high: shoulder - 0.13,
		depth: Math.min(frame.clearance * 0.4, arcade ? 1.9 : 2.4)
	}));
}
