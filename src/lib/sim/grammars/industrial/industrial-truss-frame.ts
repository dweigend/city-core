/** Welded steel trusses: straight ones, and mitred rings around consecutive edges of one tier. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { type Paint, paintOf, type ToneName } from './industrial-mesh.ts';
import * as sections from './industrial-sections.ts';
import type { TierSite } from './industrial-tier-site.ts';
import { type Range, range } from './industrial-topology.ts';

const { moved, UP } = sections;

/** Writer, lateral direction and paint shared by all members of one flat frame. */
interface TrussFrame extends Pick<TierSite, 'members'> {
	readonly side: Vector3;
	readonly paint: Paint;
}

type Chords = readonly [lower: sections.Points, upper: sections.Points];

/** Chord height, post width and member depth in meters. */
export const TRUSS = { chord: 0.15, post: 0.12, depth: 0.15 } as const;
/** Sections of the members. Webs are slimmer than the posts between them. */
const CHORD = [TRUSS.depth, TRUSS.chord] as const;
const POST = [TRUSS.depth, TRUSS.post] as const;
const WEB = [TRUSS.depth * 0.82, TRUSS.post * 0.6] as const;
/** Target length of a pair of panels in meters, and the most pairs in one truss. */
const PANEL_PAIR = { length: 3.2, max: 8 } as const;
/** Section of a wall tie, and the setback where a ring stops at an unclaimed edge. */
const TIE = [0.13, 0.13] as const;
const RUN_MARGIN = 0.3;
/** Narrowest panel in meters. Smaller bays merge evenly on tapered walls. */
const MIN_PANEL = 1.2;

/** Emits a flush truss `height` meters above its lower chord axis. */
export function straightTruss(site: TierSite, line: sections.Line, height: number, tone: ToneName) {
	const [start, end] = line;
	const pairs = Math.round(start.distanceTo(end) / PANEL_PAIR.length);
	const panels = 2 * Math.max(1, Math.min(PANEL_PAIR.max, pairs));
	const axis = end.clone().sub(start);
	const [side, paint] = [UP.clone().cross(axis).normalize(), paintOf(tone, 'steel')];
	const frame = { members: site.members, side, paint };
	const reach = axis.normalize().multiplyScalar(TRUSS.post / 2);
	const chord = (rise: number) => {
		const [from, to] = [moved(start, UP, rise), moved(end, UP, rise)];
		site.members.box(from.clone().sub(reach), to.clone().add(reach), side, CHORD, paint);
		return range(panels + 1).map((i) => from.clone().lerp(to, i / panels));
	};
	const chords = [chord(0), chord(height)] as const;
	framePosts(frame, chords, [0, panels]);
	frameWebs(frame, chords);
}

/** Posts between two chords. Without webs only the `ends` remain, on the chord axes. */
function framePosts(frame: TrussFrame, chords: Chords, ends: readonly number[]): void {
	const { members, side, paint } = frame;
	const subdivided = members.shows('subdivision');
	const inner = subdivided ? range(chords[0].length).slice(1, -1) : [];
	for (const i of [...ends, ...inner].sort((a, b) => a - b)) {
		const [bottom, top] = [chords[0][i], chords[1][i]];
		const share = TRUSS.chord / 2 / Math.max(top.y - bottom.y, TRUSS.chord);
		const [foot, head] = [bottom.clone().lerp(top, share), top.clone().lerp(bottom, share)];
		const [low, high] = subdivided ? [foot, head] : [bottom, top];
		members.box(low.clone().setY(foot.y), high.clone().setY(head.y), side, POST, paint);
	}
}

/** Mirror-symmetric webs rising toward the middle; an odd middle panel gets a chevron. */
function frameWebs({ members, side, paint }: TrussFrame, [lower, upper]: Chords): void {
	if (!members.shows('subdivision')) return;
	const web = (from: Vector3, to: Vector3) => members.box(from, to, side, WEB, paint);
	const panels = lower.length - 1;
	for (const i of range(panels)) {
		const middle = 2 * i + 1 - panels;
		const [left, right] = [lower[i], lower[i + 1]];
		if (middle < 0) web(left, upper[i + 1]);
		if (middle > 0) web(upper[i], right);
		if (middle !== 0) continue;
		// The chevron legs meet side by side, not overlapping, under the apex.
		const apex = upper[i].clone().lerp(upper[i + 1], 0.5);
		const along = right.clone().sub(left).normalize();
		const half = (WEB[1] / 2) * (left.distanceTo(apex) / Math.max(apex.y - left.y, 1e-6));
		web(left, moved(apex, along, -half));
		web(right, moved(apex, along, half));
	}
}

/** A truss ring with mitred corners. Runs end at edges missing from a storey. */
interface RingRun {
	/** Chord elevations in ascending order, with one storey of edges between each pair. */
	readonly levels: readonly number[];
	readonly storeys: readonly ReadonlySet<number>[];
	/** Chord axis in meters from the wall face. Negative values stand behind it. */
	readonly reach: number;
	/** Panels on an edge at least `width` meters wide. Follows the bays if unset. */
	readonly panels?: (edge: number, width: number) => number;
	/** Whether all levels, only the lowest or none are tied back to the wall. */
	readonly ties: 'all' | 'lowest' | 'none';
	/** Deck elevation carrying the lowest chord on legs. */
	readonly deck?: number;
	readonly tone?: ToneName;
}

/** One edge of a run in one storey, with the edges it can mitre into. */
interface RingBay extends Readonly<Record<'edge' | 'storey', number>> {
	readonly edges: ReadonlySet<number>;
}

/** One connected truss ring whose chords meet flush at shared corner posts. */
export class RingTruss {
	private readonly tone: ToneName;
	private readonly depth: Range;

	constructor(
		private readonly site: TierSite,
		private readonly run: RingRun
	) {
		this.tone = run.tone ?? 'metal';
		this.depth = [run.reach - TRUSS.depth / 2, run.reach + TRUSS.depth / 2];
	}

	/** Emits the chords of all levels and the frames between them. */
	emit(): void {
		const { levels, storeys } = this.run;
		for (const level of levels.keys()) this.emitLevel(level);
		for (const [storey, edges] of storeys.entries()) {
			for (const edge of edges) this.emitBay({ edge, storey, edges });
		}
	}

	/** Chords and wall ties at one level, shared by the storeys below and above it. */
	private emitLevel(level: number): void {
		const { site, run, depth } = this;
		const above = run.storeys[level] ?? new Set<number>();
		const edges = new Set([...(run.storeys[level - 1] ?? []), ...above]);
		for (const edge of edges) {
			const wall = site.wall(edge, run.levels[level] - TRUSS.chord / 2);
			const section = wall.band(depth, site.joints(wall, edges, RUN_MARGIN, depth[1]));
			site.members.band(section, TRUSS.chord, this.tone);
			const storey = above.has(edge) ? level : level - 1;
			if (run.ties !== 'none') this.emitTies(level, { edge, storey, edges });
		}
	}

	/** Posts, webs and deck legs of one edge between two chord levels. */
	private emitBay(bay: RingBay): void {
		const { run, site } = this;
		const wall = site.wall(bay.edge, run.levels[bay.storey]);
		const paint = paintOf(this.tone, 'steel');
		const frame = { members: site.members, side: wall.outward, paint };
		const lower = this.chordNodes(bay, wall.y);
		const chords = [lower, this.chordNodes(bay, run.levels[bay.storey + 1])] as const;
		const spans: Chords[] = [chords];
		if (bay.storey === 0 && run.deck !== undefined) {
			// A deck counts as a chord axis whose upper face is flush with the ground of the legs.
			const { deck } = run;
			spans.push([lower.map((node) => node.clone().setY(deck - TRUSS.chord / 2)), lower]);
		}
		for (const span of spans) {
			if (bay.edges.has(wall.previous)) this.emitCornerPost(bay.edge, span[0][0].y, span[1][0].y);
			framePosts(frame, span, openEnds(bay, wall, lower));
		}
		frameWebs(frame, chords);
	}

	/** Ties from the wall to the chord nodes. Open ends are tied at every level, so none hangs. */
	private emitTies(level: number, bay: RingBay): void {
		const { site, run, depth } = this;
		const y = run.levels[level];
		const wall = site.wall(bay.edge, y);
		const [feet, nodes] = [this.ringNodes(bay, wall), this.chordNodes(bay, y)];
		const tied = run.ties === 'all' || level === 0;
		if (tied && bay.edges.has(wall.previous)) {
			const outline = site.wall(bay.edge, this.outlineLevel(y, y));
			site.members.box(wall.point(0), outline.mitre(0, depth[0]).setY(y), UP, TIE);
		}
		const inner = tied && site.members.lod === 0 ? range(nodes.length).slice(1, -1) : [];
		for (const i of [...openEnds(bay, wall, nodes), ...inner].sort((a, b) => a - b)) {
			const foot = feet[i].addScaledVector(wall.outward, -run.reach);
			const head = nodes[i].addScaledVector(wall.outward, -TRUSS.depth / 2);
			site.members.box(foot, head, UP, TIE);
		}
	}

	/** Post on a shared corner mitre between the inner faces of two chord axes. */
	private emitCornerPost(vertex: number, lower: number, upper: number): void {
		const sections = [lower, upper].map((axis, i) => {
			const y = axis + (i ? -TRUSS.chord / 2 : TRUSS.chord / 2);
			const wall = this.site.wall(vertex, this.outlineLevel(axis, y));
			return wall.corner(TRUSS.post, this.depth).map((point) => point.setY(y));
		});
		this.site.members.sweep(sections, paintOf(this.tone, 'matte'));
	}

	/** Elevation that outlines a member at `y`. Without webs, members follow the chord at `axis`. */
	private outlineLevel(axis: number, y: number): number {
		if (this.site.members.shows('subdivision')) return y;
		return Math.max(axis, this.run.levels[0]) - TRUSS.chord / 2;
	}

	private chordNodes(bay: RingBay, y: number): sections.Points {
		const wall = this.site.wall(bay.edge, this.outlineLevel(y, y));
		return this.ringNodes(bay, wall).map((node) => node.setY(y));
	}

	/** Points on the chord axis at even edge fractions. Connected ends sit on the corner mitre. */
	private ringNodes({ edge, storey, edges }: RingBay, wall: sections.WallEdge): sections.Points {
		const { site, run, depth } = this;
		const levels = run.levels.slice(storey, storey + 2);
		const width = Math.min(...levels.map((y) => site.wall(edge, y).width));
		const panels = run.panels?.(edge, width) ?? site.bays(edge, width, MIN_PANEL);
		const joints = site.joints(wall, edges, RUN_MARGIN, depth[1]);
		const [start, end] = wall.run(run.reach, sections.setBack(joints, TRUSS.post / 2));
		const inner = range(panels - 1).map((i) => wall.point((i + 1) / panels, run.reach));
		return [start, ...inner, end];
	}
}

/** Node indices at the ends of an edge that do not continue around a mitred corner. */
function openEnds({ edges }: RingBay, wall: sections.WallEdge, nodes: sections.Points): number[] {
	const isOpen = [!edges.has(wall.previous), !edges.has(wall.next)];
	return [0, nodes.length - 1].filter((_, i) => isOpen[i]);
}
