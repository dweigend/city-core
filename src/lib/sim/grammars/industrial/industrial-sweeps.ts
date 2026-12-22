/** Continuous wall-following member sections and flush rectangular frames. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { edgeNormal, mitreOffset } from '../../envelope/ring-mitre.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import { atHeight, section, UP } from './industrial-sections.ts';
import type { IndustrialTone } from './industrial-surfaces.ts';
import type { TierLattice } from './industrial-topology.ts';

/** One horizontal member section, ordered around its perimeter. */
export type MemberSection = readonly [Vector3, Vector3, Vector3, Vector3];
/** Section width along the wall and its back and front wall offsets in meters. */
export type SectionSize = readonly [width: number, back: number, front: number];

/** Chord height, post width and member depth of a flush frame in meters. */
export interface FrameSpec {
	readonly chord: number;
	readonly post: number;
	readonly depth: number;
}

/** Corners that turn at least this far get a kite section with faces parallel to both walls. */
const HARD_CORNER = Math.cos((32 * Math.PI) / 180);

/**
 * Horizontal section centered on ring vertex `vertex` at `y`, symmetric about the corner mitre.
 * At a hard inner corner the section fills the angle between both walls, `front - back` wide.
 */
export function vertexSection(
	tier: TierLattice,
	vertex: number,
	y: number,
	[width, back, front]: SectionSize
): MemberSection {
	const { ring } = section(tier, vertex, y);
	const count = ring.length;
	const before = normal(ring, (vertex + count - 1) % count, tier);
	const after = normal(ring, vertex, tier);
	const at = (offset: number) => atHeight(mitreOffset(ring, vertex, offset, tier.reference), y);
	const outer = at(front);
	const alongBefore = new Vector3(-before.z, 0, before.x).multiplyScalar(width / 2);
	const alongAfter = new Vector3(after.z, 0, -after.x).multiplyScalar(width / 2);
	const hard = before.dot(after) <= HARD_CORNER;
	if (hard && before.x * after.z - before.z * after.x > 0) {
		const inner = at(back);
		const run = (front - back) / (width / 2);
		return [
			inner,
			inner.clone().addScaledVector(alongBefore, run),
			outer,
			inner.clone().addScaledVector(alongAfter, run)
		];
	}
	if (hard) {
		return [at(back), outer.clone().add(alongBefore), outer, outer.clone().add(alongAfter)];
	}
	const tangent = alongBefore.sub(alongAfter).multiplyScalar(0.5);
	return rectangularSection(at(back), outer, tangent.negate());
}

/** Horizontal section centered at fraction `u` of an edge at `y`, square to the wall. */
export function edgeSection(
	tier: TierLattice,
	edge: number,
	u: number,
	y: number,
	[width, back, front]: SectionSize
): MemberSection {
	const wall = section(tier, edge, y);
	const half = wall.tangent.clone().multiplyScalar(width / 2);
	return rectangularSection(wall.point(u, back), wall.point(u, front), half);
}

function rectangularSection(inner: Vector3, outer: Vector3, half: Vector3): MemberSection {
	return [
		inner.clone().sub(half),
		inner.clone().add(half),
		outer.clone().add(half),
		outer.clone().sub(half)
	];
}

/** Mid-face point of a section at its front offset. */
export function sectionCenter(points: MemberSection): Vector3 {
	return points.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(4);
}

/** A chord that runs past both end nodes to the outer post faces. */
export function frameChord(
	members: IndustrialMembers,
	[start, end]: readonly [Vector3, Vector3],
	side: Vector3,
	spec: FrameSpec,
	tone: IndustrialTone
): void {
	const reach = end
		.clone()
		.sub(start)
		.normalize()
		.multiplyScalar(spec.post / 2);
	members.box(
		start.clone().sub(reach),
		end.clone().add(reach),
		side,
		[spec.depth, spec.chord],
		tone
	);
}

/**
 * A post fitted between the inner faces of chords centered on `bottom` and `top`. In a frame
 * without webs both ends stay on the chord axes, so a leaning post never slips off its chords.
 */
export function framePost(
	members: IndustrialMembers,
	bottom: Vector3,
	top: Vector3,
	side: Vector3,
	spec: FrameSpec,
	tone: IndustrialTone
): void {
	const share = spec.chord / 2 / Math.max(top.y - bottom.y, spec.chord);
	const foot = bottom.clone().lerp(top, share);
	const head = top.clone().lerp(bottom, share);
	if (members.detail < INDUSTRIAL_DETAIL.subdivision) {
		foot.setX(bottom.x).setZ(bottom.z);
		head.setX(top.x).setZ(top.z);
	}
	members.box(foot, head, side, [spec.depth, spec.post], tone);
}

/** Mirror-symmetric webs rising toward the middle; an odd middle panel gets a chevron. */
export function frameWebs(
	members: IndustrialMembers,
	lower: readonly Vector3[],
	upper: readonly Vector3[],
	side: Vector3,
	spec: FrameSpec,
	tone: IndustrialTone
): void {
	const panels = lower.length - 1;
	const web = (from: Vector3, to: Vector3) =>
		members.box(from, to, side, [spec.depth * 0.82, spec.post * 0.6], tone);
	for (let i = 0; i < panels; i++) {
		const middle = 2 * i + 1 - panels;
		if (middle < 0) web(lower[i], upper[i + 1]);
		if (middle > 0) web(upper[i], lower[i + 1]);
		if (middle === 0)
			chevron(
				[lower[i], lower[i + 1]],
				upper[i].clone().lerp(upper[i + 1], 0.5),
				spec.post * 0.6,
				web
			);
	}
}

/** Two legs from the lower nodes that meet side by side, not overlapping, under the apex. */
function chevron(
	[left, right]: readonly [Vector3, Vector3],
	apex: Vector3,
	width: number,
	web: (from: Vector3, to: Vector3) => void
): void {
	const rise = Math.max(apex.y - left.y, 1e-6);
	const shift = right.clone().sub(left).normalize();
	const half = (width / 2) * (left.distanceTo(apex) / rise);
	web(left, apex.clone().addScaledVector(shift, -half));
	web(right, apex.clone().addScaledVector(shift, half));
}

/** A closed flush frame between two chord lines; a subdivided one adds inner posts and webs. */
export function flushFrame(
	members: IndustrialMembers,
	lower: readonly [Vector3, Vector3],
	upper: readonly [Vector3, Vector3],
	spec: FrameSpec,
	[panels, tone]: readonly [number, IndustrialTone]
): void {
	const side = UP.clone().cross(lower[1].clone().sub(lower[0])).normalize();
	const nodes = (line: readonly [Vector3, Vector3]) =>
		Array.from({ length: panels + 1 }, (_, i) => line[0].clone().lerp(line[1], i / panels));
	const bottom = nodes(lower);
	const top = nodes(upper);
	frameChord(members, lower, side, spec, tone);
	frameChord(members, upper, side, spec, tone);
	const subdivided = members.detail >= INDUSTRIAL_DETAIL.subdivision;
	const posts = subdivided ? bottom.keys() : [0, panels];
	for (const i of posts) framePost(members, bottom[i], top[i], side, spec, tone);
	if (subdivided) frameWebs(members, bottom, top, side, spec, tone);
}

function normal(ring: TierLattice['reference'], edge: number, tier: TierLattice): Vector3 {
	const [x, z] = edgeNormal(ring, edge, tier.reference);
	return new Vector3(x, 0, z);
}
