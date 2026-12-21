/** Continuous mitred truss rings that wrap consecutive exposed edges of one tier. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { mitreOffset } from '../../envelope/ring-mitre.ts';
import { bandSlab, type TierComponents } from './industrial-bands.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import { atHeight, section, UP, type WallEdge } from './industrial-sections.ts';
import { type FrameSpec, framePost, frameWebs, vertexSection } from './industrial-sweeps.ts';

/** Chord, post and depth of every industrial steel truss. */
export const TRUSS: FrameSpec = { chord: 0.15, post: 0.12, depth: 0.15 };
/** Setback of a ring chord where its run stops at an unclaimed or party edge. */
const RUN_MARGIN = 0.3;

/** A continuous truss ring on consecutive claimed edges, with chords at every level. */
export interface RingRun {
	readonly edges: ReadonlySet<number>;
	readonly levels: readonly number[];
	readonly reach: number;
	readonly panel: number;
	/** Whether every chord level, or only the lowest, is tied back to the wall. */
	readonly tieAll: boolean;
}

/** One connected mitred truss ring: chords meet flush at shared corner posts. */
export function ringTruss(context: TierComponents, run: RingRun): void {
	const { tier, members } = context;
	const connects = (edge: number) => run.edges.has(edge);
	const { chord, depth } = TRUSS;
	const offsets = [run.reach - depth / 2, run.reach + depth / 2] as const;
	for (const edge of run.edges) {
		for (const y of run.levels) {
			bandSlab(
				members,
				section(tier, edge, y - chord / 2),
				offsets,
				[chord, RUN_MARGIN],
				connects,
				'metal'
			);
		}
		const count = tier.edgeRoles.length;
		if (connects((edge + count - 1) % count)) cornerPosts(context, edge, run);
		for (let k = 1; k < run.levels.length; k++) ringBay(context, edge, run, k);
	}
}

/** Kite or square posts on the shared corner mitre, tied back into the corner rib. */
function cornerPosts({ tier, members }: TierComponents, vertex: number, run: RingRun): void {
	const { chord, post, depth } = TRUSS;
	const size = [post, run.reach - depth / 2, run.reach + depth / 2] as const;
	run.levels.forEach((y, k) => {
		const ring = section(tier, vertex, y).ring;
		if (run.tieAll || k === 0) {
			const anchor = atHeight(ring[vertex], y);
			const head = atHeight(mitreOffset(ring, vertex, size[1], tier.reference), y);
			members.box(anchor, head, UP, [0.13, 0.13]);
		}
		if (k === 0) return;
		const bottom = run.levels[k - 1] + chord / 2;
		const top = y - chord / 2;
		members.sweep(
			[vertexSection(tier, vertex, bottom, size), vertexSection(tier, vertex, top, size)],
			'metal'
		);
	});
}

/** Posts, webs and ties of one edge between two chord levels, symmetric about the edge midpoint. */
function ringBay({ tier, members }: TierComponents, edge: number, run: RingRun, k: number): void {
	const count = tier.edgeRoles.length;
	const ends = [
		run.edges.has((edge + count - 1) % count),
		run.edges.has((edge + 1) % count)
	] as const;
	const wall = section(tier, edge, run.levels[k - 1]);
	const narrow = Math.min(wall.width, section(tier, edge, run.levels[k]).width);
	const panels = Math.max(1, Math.round(narrow / run.panel));
	const lower = ringNodes(tier, edge, [run, panels], run.levels[k - 1], ends);
	const upper = ringNodes(tier, edge, [run, panels], run.levels[k], ends);
	for (let i = 0; i < lower.length; i++) {
		const corner = (i === 0 && ends[0]) || (i === lower.length - 1 && ends[1]);
		if (corner || (members.lod !== 0 && i > 0 && i < lower.length - 1)) continue;
		framePost(members, lower[i], upper[i], wall.outward, TRUSS, 'metal');
		const end = i === 0 || i === lower.length - 1;
		if ((k === 1 || run.tieAll) && (members.lod === 0 || end)) tie(members, lower[i], wall, run);
	}
	if (members.lod === 0) frameWebs(members, lower, upper, wall.outward, TRUSS, 'metal');
}

/** Evenly spaced chord-center nodes; connected ends sit on the corner mitre. */
function ringNodes(
	tier: TierComponents['tier'],
	edge: number,
	[run, panels]: readonly [RingRun, number],
	y: number,
	ends: readonly [boolean, boolean]
): Vector3[] {
	const wall = section(tier, edge, y);
	const width = Math.max(wall.width, 1e-6);
	const inset = Math.min(0.45, RUN_MARGIN / width) + TRUSS.post / 2 / width;
	const first = ends[0] ? 0 : inset;
	const last = ends[1] ? 1 : 1 - inset;
	return Array.from({ length: panels + 1 }, (_, i) => {
		const u = first + ((last - first) * i) / panels;
		if ((i === 0 && ends[0]) || (i === panels && ends[1])) {
			const vertex = i === 0 ? edge : wall.next;
			return atHeight(mitreOffset(wall.ring, vertex, run.reach, tier.reference), y);
		}
		return wall.point(u, run.reach);
	});
}

/** Horizontal tie from the wall face back to the inner face of a chord node. */
function tie(members: IndustrialMembers, node: Vector3, wall: WallEdge, run: RingRun): void {
	const anchor = node.clone().addScaledVector(wall.outward, -run.reach);
	const head = node.clone().addScaledVector(wall.outward, -TRUSS.depth / 2);
	members.box(anchor, head, UP, [0.13, 0.13]);
}
