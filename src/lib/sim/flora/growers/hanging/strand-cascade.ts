/** Plans one ledge: clustered primary strands with two levels of forks (A6). */

import { clamp, lerp } from 'three/src/math/MathUtils.js';
import type { Vec3 } from '../../../ports.ts';
import { hashSeed, rng } from '../../../seeded-random.ts';
import type { Ledge } from '../../contracts/surfaces.ts';
import { HANGING_NODES, type HangingHabit, type StrandDraft } from './hanging-types.ts';

/** Strands of one ledge by branch depth. */
export type StrandCascade = readonly [
	primaries: readonly StrandDraft[],
	shoots: readonly StrandDraft[],
	tendrils: readonly StrandDraft[]
];

/** Bare ends of a ledge in meters. */
const EDGE_MARGIN = 0.25;
/** Free height in meters above the ground. */
const FLOOR_GAP = 0.18;
/** Most primary strands on one ledge. The limit is local, so neighbors never change each other. */
const MAX_PRIMARIES = 160;
/** Branching from which tendrils appear. */
const TENDRIL_BRANCHING = 0.35;

/** Plans all strands of a ledge. */
export function strandCascade(ledge: Ledge, habit: HangingHabit, seed: number): StrandCascade {
	const primaries = primaryStrands(ledge, habit, rng(hashSeed(seed, 'ledge', ledge.key)));
	const shoots = forkShoots(primaries, habit, rng(hashSeed(seed, 'ledge-shoots', ledge.key)));
	const tendrils = forkTendrils(shoots, habit, rng(hashSeed(seed, 'ledge-tendrils', ledge.key)));
	return [primaries, shoots, tendrils];
}

function primaryStrands(ledge: Ledge, habit: HangingHabit, random: () => number): StrandDraft[] {
	const usable = ledge.span - EDGE_MARGIN * 2;
	const count = Math.max(2, Math.round(usable * (1.2 + habit.density * 3.8)));
	const clusters = Math.max(2, Math.round(usable / 2.4));
	const centers = Array.from({ length: clusters }, (_, i) => (i + 0.2 + random() * 0.6) / clusters);
	return Array.from({ length: Math.min(MAX_PRIMARIES, count) }, (_, i) => {
		const along = clusteredPosition(i / count, 1 / count, habit.organic, centers, random);
		return primaryStrand(ledge, habit, along, centers.length, random);
	});
}

function primaryStrand(
	{ origin, u, w, span, dropClearance, overhang }: Ledge,
	{ length, organic }: HangingHabit,
	along: number,
	clusters: number,
	random: () => number
): StrandDraft {
	const at = EDGE_MARGIN + along * (span - EDGE_MARGIN * 2);
	const wave = 0.52 + 0.58 * Math.abs(Math.sin(along * Math.PI * clusters + 0.4));
	const envelope = 1 + (wave - 1) * (0.25 + organic * 0.75);
	const jitter = Math.max(0.3, 1 + (random() * 2 - 1) * (0.2 + organic * 0.55));
	const side = random() < 0.5 ? -1 : 1;
	const kick = side * (0.25 + organic * 0.85) * (0.5 + random() * 0.7);
	const offsetX = (random() - 0.35) * 0.1;
	const offsetZ = (random() - 0.35) * 0.1;
	return {
		anchor: [
			origin[0] + u[0] * at + w[0] * offsetX,
			origin[1] - 0.1,
			origin[2] + u[2] * at + w[2] * offsetZ
		],
		length: Math.min(length * envelope * jitter, Math.max(0.45, dropClearance - FLOOR_GAP)),
		normal: w,
		wallOffset: origin[0] * w[0] + origin[1] * w[1] + origin[2] * w[2] - overhang,
		direction: u,
		phase: random(),
		parent: -1,
		parentNode: 0,
		depth: 0,
		kick
	};
}

/** Position in [0, 1] along the ledge that drifts from an even row toward the clusters. */
function clusteredPosition(
	start: number,
	pitch: number,
	organic: number,
	centers: readonly number[],
	random: () => number
): number {
	const even = start + (0.15 + random() * 0.7) * pitch;
	const center = centers[Math.floor(random() * centers.length)];
	const scatter = (random() + random() - 1) * (0.11 / Math.sqrt(centers.length));
	return clamp(lerp(even, clamp(center + scatter, 0, 1), 0.15 + organic * 0.7), 0, 1);
}

/** Every primary carries one shoot at the rim and more along its length. */
function forkShoots(
	primaries: readonly StrandDraft[],
	{ branching, organic }: HangingHabit,
	random: () => number
): StrandDraft[] {
	return primaries.flatMap((parent, index) => {
		const count = Math.max(1, Math.round(branching * (2.2 + random() * 1.4)));
		return Array.from({ length: count }, (_, i) => {
			const isRim = i === 0;
			const node = isRim ? 1 : 2 + Math.floor(random() * (HANGING_NODES - 4));
			const reach = isRim ? 0.38 + random() * 0.25 : 0.45 + random() * 0.45;
			const length = Math.max(0.45, parent.length * (1 - shareAt(node) * 0.65) * reach);
			const side = (i + index) % 2 === 0 ? 1 : -1;
			const kick = side * (0.65 + organic * 0.75) * (0.7 + random() * 0.5);
			return forkOf(parent, index, node, { length, depth: 1, kick }, random);
		});
	});
}

/** Long shoots carry one or two tendrils that point the other way first. */
function forkTendrils(
	shoots: readonly StrandDraft[],
	{ branching, organic }: HangingHabit,
	random: () => number
): StrandDraft[] {
	if (branching < TENDRIL_BRANCHING) return [];
	const chance = Math.min(1, (branching - 0.3) * 1.35);
	return shoots.flatMap((parent, index) => {
		if (parent.length < 0.7 || random() > chance) return [];
		const count = random() < branching * 0.6 ? 2 : 1;
		return Array.from({ length: count }, (_, i) => {
			const node = 2 + Math.floor(random() * (HANGING_NODES - 5));
			const reach = (1 - shareAt(node) * 0.5) * (0.45 + random() * 0.35);
			const side = (i === 0 ? -1 : 1) * (parent.kick >= 0 ? 1 : -1);
			const kick = side * (0.7 + organic * 0.6) * (0.65 + random() * 0.5);
			const length = Math.max(0.35, parent.length * reach);
			return forkOf(parent, index, node, { length, depth: 2, kick }, random);
		});
	});
}

function forkOf(
	parent: StrandDraft,
	index: number,
	parentNode: number,
	own: Pick<StrandDraft, 'length' | 'depth' | 'kick'>,
	random: () => number
): StrandDraft {
	const { anchor, direction, normal, wallOffset } = parent;
	const side = own.kick >= 0 ? 1 : -1;
	const outward = 0.25 + random() * 0.35;
	const x = direction[0] * side + normal[0] * outward;
	const z = direction[2] * side + normal[2] * outward;
	const scale = 1 / Math.max(1e-5, Math.hypot(x, z));
	const fork: Vec3 = [x * scale, 0, z * scale];
	return {
		...{ normal, wallOffset, parentNode, ...own },
		anchor: [anchor[0], anchor[1] - parent.length * shareAt(parentNode), anchor[2]],
		direction: fork,
		phase: random(),
		parent: index
	};
}

function shareAt(node: number): number {
	return node / (HANGING_NODES - 1);
}
