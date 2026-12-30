/** Grows roof shrubs with three to five trunks, forks and fine outer shoots. */

import type { Vec3 } from '../../../ports.ts';
import type { DeckBed } from './deck-bed.ts';
import type { ShrubStem, ShrubTrunk } from './deck-types.ts';

const TAU = Math.PI * 2;
/** Shrubs per square meter at full density. */
const COVER = 0.272;
/** Rejected samples before a crowded deck counts as full, per wanted shrub. */
const TRIES = 14;
/** Shorter deck side in meters below which only compact shrubs fit. */
const NARROW_DECK = 1.8;
const SHOOT_CHANCE = 0.72;

/** Size range of the shrubs on a deck, as base values in meters plus a random span. */
interface ShrubHabit {
	readonly clearance: number;
	readonly footprint: readonly [base: number, span: number];
	readonly height: readonly [base: number, span: number];
	readonly spread: number;
}

const COMPACT: ShrubHabit = {
	clearance: 0.14,
	footprint: [0.36, 0.12],
	height: [0.68, 0.36],
	spread: 0.55
};
const FREE: ShrubHabit = {
	clearance: 0.34,
	footprint: [0.56, 0.26],
	height: [0.92, 0.58],
	spread: 0.8
};

/** Direction and size of a branch. `bow` and `lift` bend its middle outward and up in meters. */
interface BranchShape {
	readonly angle: number;
	readonly reach: number;
	readonly rise: number;
	readonly bow: number;
	readonly lift: number;
}

/** Curve of a branch together with the values its own forks need. */
interface Branch {
	readonly stem: ShrubStem;
	readonly angle: number;
	readonly length: number;
}

/** Places shrubs on a deck. Every entry holds the trunks of one shrub. */
export function growShrubs(bed: DeckBed, density: number, random: () => number): ShrubTrunk[][] {
	const habit = bed.shortSide < NARROW_DECK ? COMPACT : FREE;
	const wanted = Math.round(bed.area * COVER * density);
	const shrubs: ShrubTrunk[][] = [];
	for (let i = 0; i < wanted * TRIES && shrubs.length < wanted; i++) {
		const spot = bed.sample(random);
		const footprint = habit.footprint[0] + random() * habit.footprint[1];
		if (!bed.claim(spot, footprint, habit.clearance, 'shrub')) continue;
		shrubs.push(growTrunks(bed.rootAt(spot), habit, random));
	}
	return shrubs;
}

function growTrunks(root: Vec3, habit: ShrubHabit, random: () => number): ShrubTrunk[] {
	const shrubHeight = habit.height[0] + random() * habit.height[1];
	const spread = habit.spread + random() * 0.32;
	const count = 3 + Math.floor(random() * 3);
	const yaw = random() * TAU;
	return Array.from({ length: count }, (_, i) => {
		const angle = yaw + (i / count) * TAU + (random() - 0.5) * 0.52;
		const reach = (0.28 + random() * 0.34) * spread;
		const height = shrubHeight * (0.72 + random() * 0.32);
		const baseRadius = 0.024 * (0.85 + random() * 0.35);
		const stem: ShrubStem = {
			...arch(root, { angle, reach, rise: height, bow: 0.14 * reach, lift: 0.08 }),
			...{ baseRadius, tipRadius: baseRadius * 0.44, depth: 0, birth: 0 }
		};
		const forks = growForks({ stem, angle, length: height }, random);
		return { root, height, phase: random(), stems: [stem, ...forks] };
	});
}

/** Two or three forks alternate along the trunk; most of them carry an outer shoot. */
function growForks(trunk: Branch, random: () => number): ShrubStem[] {
	const count = 2 + Math.floor(random() * 2);
	return Array.from({ length: count }, (_, i) => {
		const attach = 0.42 + (i / count) * 0.44;
		const side = i % 2 === 0 ? 1 : -1;
		const angle = trunk.angle + side * (0.55 + random() * 0.55);
		const length = trunk.length * (0.36 + random() * 0.22);
		const shape = {
			angle,
			reach: length * (0.68 + random() * 0.3),
			rise: length * (0.56 + random() * 0.32)
		};
		const baseRadius = trunk.stem.baseRadius * 0.56;
		const stem: ShrubStem = {
			...arch(pointOn(trunk.stem, attach), { ...shape, bow: 0.06, lift: 0.06 }),
			...{ baseRadius, tipRadius: baseRadius * 0.46, depth: 1, birth: 0.26 + attach * 0.25 }
		};
		return random() < SHOOT_CHANCE ? [stem, growShoot({ stem, angle, length }, random)] : [stem];
	}).flat();
}

function growShoot(fork: Branch, random: () => number): ShrubStem {
	const start = pointOn(fork.stem, 0.58 + random() * 0.24);
	const side = random() > 0.5 ? 1 : -1;
	const angle = fork.angle + side * (0.45 + random() * 0.45);
	const length = fork.length * (0.5 + random() * 0.25);
	const { baseRadius } = fork.stem;
	return {
		...arch(start, { angle, reach: length * 0.72, rise: length * 0.62, bow: 0.04, lift: 0.04 }),
		...{ baseRadius: baseRadius * 0.58, tipRadius: baseRadius * 0.28, depth: 2, birth: 0.52 }
	};
}

function arch(start: Vec3, { angle, reach, rise, bow, lift }: BranchShape) {
	const [x, y, z] = start;
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const middle = reach / 2 + bow;
	const control: Vec3 = [x + cos * middle, y + rise / 2 + lift, z + sin * middle];
	const end: Vec3 = [x + cos * reach, y + rise, z + sin * reach];
	return { start, control, end };
}

function pointOn({ start, control, end }: ShrubStem, t: number): Vec3 {
	const at = (axis: 0 | 1 | 2) =>
		start[axis] * (1 - t) ** 2 + control[axis] * 2 * (1 - t) * t + end[axis] * t ** 2;
	return [at(0), at(1), at(2)];
}
