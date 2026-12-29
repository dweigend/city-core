/** Branching growth graph of a bubble colony: seeds, shoots and closed loops around free circles. */

import type { Extent } from '../../facade/facade-site.ts';
import type { GeodesicSphere } from './eco-geodesic.ts';

/** Circle in wall meters that a colony leaves free, such as the center of a window. */
export interface BubbleVoid {
	readonly x: number;
	readonly y: number;
	readonly radius: number;
}

/** Bubble of a colony. */
export interface BubbleNode extends GeodesicSphere {
	/** Share of the sphere filled with algae culture, `[0.04, 0.96]`. */
	readonly fill: number;
}

/** Colony as bubbles and index pairs of bridged bubbles. */
export interface BubbleGraph {
	readonly nodes: readonly BubbleNode[];
	readonly links: readonly (readonly [from: number, to: number])[];
}

/** Rules of one colony; everything is deterministic in `roll`. */
export interface GrowthPlan {
	readonly x: Extent;
	readonly y: Extent;
	/** Plane that every bubble touches from the front. */
	readonly z: number;
	readonly voids: readonly BubbleVoid[];
	readonly count: number;
	readonly radius: Extent;
	/** Repeatable value in `[0, 1)` for a stable key. */
	readonly roll: (key: string) => number;
	/** Local growth between sparse small and dense large bubbles, `[0, 1]`. */
	readonly vigor: (x: number, y: number) => number;
	/** Mean fill of the bubbles, `[0, 1]`. */
	readonly fill: number;
}

/** Distance between independent seeds along the wall in meters. */
const SEED_STEP = 12;
/** Attempts per bubble before a crowded colony stops growing. */
const TRIES = 16;
/** Smallest center distance of two bubbles in sums of their radii. */
const CLEARANCE = 1.03;
/** Largest center distance of two bubbles that a further neck closes to a loop. */
const LOOP_REACH = 1.42;
/** Most necks per bubble in the whole colony. */
export const MAX_NECKS = 1.25;

/** Grows bubbles from evenly spaced seeds until `count` or until no room is left. */
export function growBubbles(plan: GrowthPlan): BubbleGraph {
	const { count, roll } = plan;
	const nodes: BubbleNode[] = [];
	const links: (readonly [number, number])[] = [];
	const seeds = Math.min(count, Math.max(1, Math.round((plan.x[1] - plan.x[0]) / SEED_STEP)));
	for (let i = 0; i < seeds * TRIES && nodes.length < seeds; i++) {
		const seed = seedAt(plan, nodes.length, seeds, i);
		if (isFree(plan, nodes, seed)) nodes.push(seed);
	}
	for (let i = 0; nodes.length > 0 && nodes.length < count && i < count * TRIES; i++) {
		const parent = Math.floor(nodes.length * roll(`parent/${i}`));
		const shoot = shootFrom(plan, nodes[parent], i);
		const isGrown = roll(`vigor/${i}`) < 0.25 + 0.75 * plan.vigor(shoot.center[0], shoot.center[1]);
		if (!isGrown || !isFree(plan, nodes, shoot) || isCut(plan, nodes[parent], shoot)) continue;
		links.push([parent, nodes.length]);
		nodes.push(shoot);
	}
	return { nodes, links: [...links, ...loopsOf(plan, nodes, links)] };
}

/** Seed in its own section of the wall, in the lower half where the culture is fed. */
function seedAt(plan: GrowthPlan, index: number, seeds: number, attempt: number): BubbleNode {
	const [[x0, x1], [y0, y1]] = [plan.x, plan.y];
	const x = x0 + ((x1 - x0) * (index + 0.15 + 0.7 * plan.roll(`seed-x/${attempt}`))) / seeds;
	return bubbleAt(
		plan,
		x,
		y0 + (y1 - y0) * 0.6 * plan.roll(`seed-y/${attempt}`),
		`seed/${attempt}`
	);
}

/** Bubble next to its parent in a random direction. */
function shootFrom(plan: GrowthPlan, parent: BubbleNode, attempt: number): BubbleNode {
	const angle = Math.PI * 2 * plan.roll(`angle/${attempt}`);
	const [x, y] = parent.center;
	const step = parent.radius * (2 + 0.3 * plan.roll(`gap/${attempt}`));
	const place = (reach: number) =>
		bubbleAt(plan, x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, `${attempt}`);
	const probe = place(step);
	// The radius of the probe sets the final distance, so that every gap fits both bubbles.
	return { ...place(step + (probe.radius - parent.radius) * 1.1), radius: probe.radius };
}

function bubbleAt(plan: GrowthPlan, x: number, y: number, key: string): BubbleNode {
	const {
		roll,
		radius: [min, max],
		z,
		fill
	} = plan;
	const size = 0.55 * roll(`size/${key}`) + 0.45 * plan.vigor(x, y);
	const radius = min + (max - min) * size;
	const level = fill * (0.45 + 1.1 * roll(`fill/${key}`));
	return {
		center: [x, y, z + radius * (0.55 + 0.4 * roll(`depth/${key}`))],
		radius,
		fill: Math.min(0.96, Math.max(0.04, level))
	};
}

/** Whether a bubble lies in the region, off the voids and clear of all others. */
function isFree(
	{ x, y, voids }: GrowthPlan,
	nodes: readonly BubbleNode[],
	node: BubbleNode
): boolean {
	const { center, radius } = node;
	const isInside =
		center[0] - radius >= x[0] &&
		center[0] + radius <= x[1] &&
		center[1] - radius >= y[0] &&
		center[1] + radius <= y[1];
	if (!isInside) return false;
	const isOpen = voids.every(
		(free) => Math.hypot(free.x - center[0], free.y - center[1]) > free.radius + radius * 0.7
	);
	return (
		isOpen &&
		nodes.every((other) => distance(node, other) >= CLEARANCE * (node.radius + other.radius))
	);
}

/** Whether the neck between two bubbles crosses a void. */
function isCut(
	{ voids }: GrowthPlan,
	{ center: a }: BubbleNode,
	{ center: b }: BubbleNode
): boolean {
	const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
	return voids.some(({ x, y, radius }) => {
		const share = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy);
		const t = Math.min(1, Math.max(0, share));
		return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < radius;
	});
}

/** Necks between further neighbors, which turn the tree into a net around its voids. */
function loopsOf(
	plan: GrowthPlan,
	nodes: readonly BubbleNode[],
	links: readonly (readonly [number, number])[]
): (readonly [number, number])[] {
	const known = new Set(links.map(([a, b]) => a * nodes.length + b));
	const room = Math.floor(nodes.length * MAX_NECKS) - links.length;
	const pairs = nodes.flatMap((node, a) =>
		nodes.flatMap((other, b): (readonly [number, number])[] => {
			const isNear = b > a && distance(node, other) < LOOP_REACH * (node.radius + other.radius);
			return isNear && !known.has(a * nodes.length + b) && !isCut(plan, node, other)
				? [[a, b]]
				: [];
		})
	);
	return pairs.slice(0, Math.max(0, room));
}

function distance({ center: a }: BubbleNode, { center: b }: BubbleNode): number {
	return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
