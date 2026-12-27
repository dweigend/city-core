/** Lays a bay and storey lattice over the walls of a tier and bounds the inward step of each bay. */

import { foldBounds, type Turn, type WallFrame } from './brutalist-frame.ts';
import { cornerSlope, wallFrames } from './brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';

/** One wall of the lattice; party walls hold a single bay that never steps. */
export interface StepWall {
	readonly frame: WallFrame;
	/** Position of the first bay in the ring of all bays. */
	readonly first: number;
	readonly bays: number;
	/** Bay width in meters. */
	readonly pitch: number;
}

/** Address of one bay and storey. */
export interface StepCell {
	/** Position in the ring of all bays, stable over all storeys. */
	readonly ring: number;
	readonly wall: StepWall;
	/** Bay on its wall and storey above the base. */
	readonly bay: number;
	readonly row: number;
}

/** Bays, storeys and step limits shared by a law and the shell. */
export interface StepLattice {
	readonly walls: readonly StepWall[];
	/** Bays around the whole ring. */
	readonly count: number;
	/** Storey boundaries from the base to the crown in meters above the foundation. */
	readonly levels: readonly number[];
	/** Depth of one step in meters. */
	readonly unit: number;
	/** Largest step of each bay, zero on party walls. */
	readonly limits: readonly number[];
}

/** Share of the free depth that opposing walls may each give up. */
const DEPTH_SHARE = 0.3;
/** Share of a corner bay that its mitre may consume. */
const CORNER_SHARE = 0.8;
/** Sharper corners would blunt the mitre and tilt a stepped bay. */
const MAX_SLOPE = 4;
/** Shortest storey, as a share of the floor height, that keeps its own row. */
const MIN_ROW = 0.55;

/** Divides every wall into bays and the body into whole storeys, and bounds the steps of each bay. */
export function stepLattice(
	tier: BrutalistTier,
	design: TierDesign,
	depth: { readonly unit: number } | { readonly steps: number }
): StepLattice {
	const frames = wallFrames(tier);
	const { base, head, floor, datum } = foldBounds(tier, design);
	const unit = 'unit' in depth ? depth.unit : stepUnit(frames, design.depth, depth.steps);
	const levels = [base];
	for (let i = Math.floor((base - datum) / floor) + 1; datum + i * floor < head; i++) {
		const y = datum + i * floor;
		if (Math.min(y - levels[levels.length - 1], head - y) >= floor * MIN_ROW) levels.push(y);
	}
	levels.push(head);
	let count = 0;
	const walls = frames.map((frame): StepWall => {
		const bays = frame.party ? 1 : Math.max(1, Math.round(frame.width / design.bay));
		const first = count;
		count += bays;
		return { frame, first, bays, pitch: frame.width / bays };
	});
	const limits = walls.flatMap((_, i) => wallLimits(walls, i, unit));
	joinCorners(limits, cornerBays(walls), Math.min);
	return { walls, count, levels, unit, limits };
}

/** Pairs of bays that meet in a corner without a party wall. */
export function cornerBays(walls: readonly StepWall[]): (readonly [last: number, first: number])[] {
	return walls.flatMap((wall, i) => {
		const next = walls[(i + 1) % walls.length];
		if (wall.frame.party || next.frame.party) return [];
		return [[wall.first + wall.bays - 1, next.first] as const];
	});
}

/** Gives both bays of every corner the same value, also along chains of single-bay walls. */
export function joinCorners(
	values: number[],
	pairs: readonly (readonly [number, number])[],
	pick: (a: number, b: number) => number
): void {
	while (pairs.some(([a, b]) => values[a] !== values[b])) {
		for (const [a, b] of pairs) values[a] = values[b] = pick(values[a], values[b]);
	}
}

/** Depth of one step in meters, reduced where the free depth would not hold `count` authored ones. */
function stepUnit(frames: readonly WallFrame[], depth: number, count: number): number {
	const rooms = frames
		.filter(({ party }) => !party)
		.map(({ clearance, reach }) => Math.min(clearance, reach) * DEPTH_SHARE);
	return Math.min(depth, ...rooms.map((room) => room / count));
}

function wallLimits(walls: readonly StepWall[], index: number, unit: number): number[] {
	const { frame, bays, pitch } = walls[index];
	const before = walls[(index + walls.length - 1) % walls.length].frame;
	const after = walls[(index + 1) % walls.length].frame;
	if (frame.party) return [0];
	const start = cornerSlope(frame.start, before.party);
	const end = cornerSlope(frame.end, after.party);
	const deepest = Math.min(frame.clearance, frame.reach) * DEPTH_SHARE;
	return Array.from({ length: bays }, (_, bay) => {
		const left = bay || CORNER_SHARE;
		const right = bays - 1 - bay || CORNER_SHARE;
		const blunt =
			(bay === 0 && blunts(frame.start, before.party)) ||
			(bay === bays - 1 && blunts(frame.end, after.party));
		const shared = bays === 1 ? 0.4 : 0.95;
		const room = Math.min(deepest, (shared * pitch * left) / start, (shared * pitch * right) / end);
		return blunt ? 0 : Math.floor(room / unit + 1e-9);
	});
}

/** Whether a mitre at this corner would be cut short, which tilts the bay that ends there. */
function blunts({ sin, cos }: Turn, besideParty: boolean): boolean {
	if (besideParty) return Math.abs(sin) * MAX_SLOPE < 1;
	return Math.abs(sin) > MAX_SLOPE * (1 + cos);
}
