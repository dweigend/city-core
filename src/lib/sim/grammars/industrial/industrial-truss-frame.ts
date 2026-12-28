/** Flat welded steel truss frames: chords, posts and webs. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { type Paint, paintOf, type ToneName } from './industrial-mesh.ts';
import * as sections from './industrial-sections.ts';
import type { TierSite } from './industrial-tier-site.ts';
import { range } from './industrial-topology.ts';

const { moved, UP } = sections;

/** Writer, lateral direction and paint shared by all members of one flat frame. */
interface TrussFrame extends Pick<TierSite, 'members'> {
	readonly side: Vector3;
	readonly paint: Paint;
}

/** Nodes on the axes of both chords. */
export type Chords = readonly [lower: sections.Points, upper: sections.Points];

/** Chord height, post width and member depth in meters. */
export const TRUSS = { chord: 0.15, post: 0.12, depth: 0.15 } as const;
/** Sections of the members. Webs are slimmer than the posts between them. */
const CHORD = [TRUSS.depth, TRUSS.chord] as const;
const POST = [TRUSS.depth, TRUSS.post] as const;
const WEB = [TRUSS.depth * 0.82, TRUSS.post * 0.6] as const;
/** Target length of a pair of panels in meters, and the most pairs in one truss. */
const PANEL_PAIR = { length: 3.2, max: 8 } as const;
/** Emits a flush truss `height` meters above its lower chord axis. */
export function straightTruss(
	site: TierSite,
	line: sections.Line,
	height: number,
	tone: ToneName
): void {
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
export function framePosts(frame: TrussFrame, chords: Chords, ends: readonly number[]): void {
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
export function frameWebs({ members, side, paint }: TrussFrame, [lower, upper]: Chords): void {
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
