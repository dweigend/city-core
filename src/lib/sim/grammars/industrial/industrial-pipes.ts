/** Process pipes: riser groups on a pier axis with flanges and clips, and manifold headers. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { type RiserStop, riserStops, STANDOFF } from './industrial-riser-route.ts';
import { moved, UP } from './industrial-sections.ts';
import { spansOverlap, type TierSite } from './industrial-tier-site.ts';
import { edgeWidth, neighbors, type Range, range } from './industrial-topology.ts';

const RUNS = { single: 1, twin: 2, triple: 3, manifold: 3 } as const;
/** Largest riser radius, radii per pitch, and half-width with flange and clearance in meters. */
const RISER = { maxRadius: 0.18, pitchRadii: 2.6, clearance: 0.3 } as const;
/** Pitch between risers and distance of the last one from a corner, on wide and narrow walls. */
const PITCH = { size: 0.59, maxShare: 0.16 } as const;
const INSET = { size: 0.48, maxShare: 0.25 } as const;
/** Radius of a manifold header and its setback before a blocked corner in meters. */
const HEADER = { radius: 0.16, margin: 0.43 } as const;
/** Preference of street fronts and of walls that already carry a shaft. */
const PREFERENCE = { street: 0.35, shaft: 0.5 } as const;
/** Shortest straight that carries a flange or clips, in meters. */
const MIN_FITTED = 0.95;
/** Clip pitch along a straight, and the profile of its rail and standoffs in meters. */
const CLIP = { pitch: 2.6, size: [0.07, 0.07] } as const;

/** Lateral placement of one riser group on an edge, in edge fractions. */
interface RiserLane {
	readonly edge: number;
	readonly axes: readonly number[];
	readonly span: Range;
	readonly pitch: number;
}

/** Emits primary process pipes and, in manifold mode, a discontinuous perimeter header. */
export function emitPipes(site: TierSite): void {
	const { tier, members, params } = site;
	if (params.pipes === 'off' || members.lod === 2) return;
	const score = (edge: number) => {
		const street = tier.edgeRoles[edge] === 'street' ? PREFERENCE.street : 1;
		const shaft = site.bands[edge].some(({ far }) => far === Infinity) ? PREFERENCE.shaft : 1;
		return edgeWidth(tier.reference, edge) * (street * shaft);
	};
	const ranked = [...site.open].sort((a, b) => score(b) - score(a));
	// A narrow lot between a gate and a stack still fits a reduced group.
	const most = RUNS[params.pipes];
	const counts = range(most).map((i) => most - i);
	const lanes = counts.flatMap((count) => ranked.flatMap((edge) => riserLanes(site, edge, count)));
	lanes.some((lane) => emitRisers(site, lane));
	if (params.pipes === 'manifold') emitManifold(site);
}

/** Lanes on the outermost bay piers first, then beside the corner piers, clear of the gate. */
function riserLanes(site: TierSite, edge: number, count: number): RiserLane[] {
	const width = edgeWidth(site.tier.reference, edge);
	const bays = site.bays(edge);
	const pitch = Math.min(PITCH.maxShare, PITCH.size / width);
	const half = ((count - 1) / 2) * pitch;
	const corner = Math.min(INSET.maxShare, INSET.size / width) + half;
	const piers = bays > 2 ? [1 / bays, 1 - 1 / bays] : [];
	// The gate takes the middle bay, or the middle pair on even counts.
	const gate = (bays % 2 ? 0.5 : 1) / bays;
	const isBlocked = (span: Range) =>
		edge === site.entrance && spansOverlap([0.5 - gate, 0.5 + gate], span);
	const reach = half + RISER.clearance / width;
	const lanes = [...piers, corner, 1 - corner].map((center) => ({
		edge,
		axes: range(count).map((i) => center - half + i * pitch),
		span: [center - reach, center + reach] as const,
		pitch
	}));
	return lanes.filter(({ span }) => !isBlocked(span));
}

/** Routes a riser group up its lane. Returns whether the lane was free. */
function emitRisers(site: TierSite, lane: RiserLane): boolean {
	const { edge, axes, span, pitch } = lane;
	const { tier, members } = site;
	const stops = riserStops(site, edge, span);
	const walls = stops.map(({ y }) => site.wall(edge, y));
	const riser = (u: number, reach = 0) =>
		walls.map((wall, i) => wall.point(u, stops[i].offset + reach));
	if (!stops.length || !axes.every((u) => members.fits(riser(u, RISER.clearance)))) return false;
	const bands = stops.slice(1).flatMap(({ y: top, offset }, i) => {
		const { y: bottom } = stops[i];
		return top > bottom ? [{ bottom, top, near: offset - 0.28, far: offset + 0.29, span }] : [];
	});
	if (!site.claim(edge, ...bands)) return false;
	const narrowest = Math.min(...walls.map(({ width }) => width));
	const radius = Math.min(RISER.maxRadius, (narrowest * pitch) / RISER.pitchRadii);
	// Outer risers share one U-bend at the foot, which a middle riser drops into.
	const risers = axes.map((u) => riser(u));
	const [first, ...others] = risers;
	const last = others.pop() ?? [first[0].clone().setY(tier.volume.bottomY)];
	members.pipeRun([...[...first].reverse(), ...last], radius);
	for (const middle of others) members.pipeRun(middle, radius);
	for (const points of risers) {
		const tip = points[points.length - 1];
		members.pipe(tip, moved(tip, UP, 0.28), radius * 1.18, 'metal', 0);
		if (members.shows('fittings')) emitFlanges(site, points, radius);
	}
	if (members.lod === 0) emitClips(site, lane, stops, radius);
	return true;
}

/** Collars halfway along the longer straights of one riser. */
function emitFlanges({ members }: TierSite, points: readonly Vector3[], radius: number): void {
	for (const [i, end] of points.slice(1).entries()) {
		const axis = end.clone().sub(points[i]);
		if (axis.length() <= MIN_FITTED) continue;
		const middle = points[i].clone().lerp(end, 0.5);
		axis.normalize();
		members.pipe(moved(middle, axis, -0.07), moved(middle, axis, 0.07), radius * 1.24, 'metal');
	}
}

/** Rails on two standoffs along every straight in the wall lane. Low tiers keep the end clips. */
function emitClips(site: TierSite, lane: RiserLane, stops: readonly RiserStop[], radius: number) {
	const { members } = site;
	const { edge, axes } = lane;
	const elevations = stops.slice(1).flatMap((stop, i) => {
		const { y: bottom, offset } = stops[i];
		const length = stop.y - bottom;
		const straight = stop.offset === offset && offset <= STANDOFF + 0.1;
		if (!straight || length <= MIN_FITTED) return [];
		const clips = 2 * Math.max(1, Math.round(length / CLIP.pitch / 2));
		const all = range(clips).map((k) => bottom + (length * (k + 0.5)) / clips);
		const kept = members.shows('fittings') ? all : [all[0], all[clips - 1]];
		return kept.map((y) => ({ y, reach: offset - radius }));
	});
	const [first, last] = [axes[0], axes[axes.length - 1]];
	for (const { y, reach } of elevations) {
		const wall = site.wall(edge, y);
		const overhang = Math.max(radius, 0.12) / wall.width;
		const ends = [wall.point(first - overhang, reach), wall.point(last + overhang, reach)];
		members.box(ends[0], ends[1], UP, CLIP.size);
		for (const u of new Set([first, last])) {
			members.box(wall.point(u), wall.point(u, reach), UP, CLIP.size);
		}
	}
}

/** Header pipe around all free walls of the least interrupted level, bent at shared corners. */
function emitManifold(site: TierSite): void {
	const { reference, volume } = site.tier;
	const { bottomY, topY } = volume;
	const band = (y: number) => ({ bottom: y - 0.24, top: y + 0.24, near: 0.52, far: 1.06 });
	const free = (y: number) => [...site.open].filter((edge) => site.isFree(edge, band(y))).length;
	const elevations = [...site.preferredLevels(0.5), bottomY + (topY - bottomY) * 0.35];
	elevations.sort((a, b) => free(b) - free(a));
	const run = site.claimRun(elevations, band);
	if (!run) return;
	const { y, edges } = run;
	const joint = (neighbor: number) => (edges.has(neighbor) ? 'mitre' : HEADER.margin);
	const starts = [...edges].filter((edge) => !edges.has(neighbors(reference, edge)[0]));
	for (const start of starts.length ? starts : [0]) {
		const walls = [site.wall(start, y)];
		let { next } = walls[0];
		while (edges.has(next) && next !== start) {
			walls.push(site.wall(next, y));
			[, next] = neighbors(reference, next);
		}
		const ends = walls.map((wall) => wall.run(STANDOFF, [joint(wall.previous), joint(wall.next)]));
		// A closed header starts and ends flush on one straight, so every corner gets an elbow.
		const seam = starts.length ? [] : [walls[0].point(0.5, STANDOFF)];
		const foot = starts.length ? [ends[0][0]] : seam;
		site.members.pipeRun([...foot, ...ends.map(([, end]) => end), ...seam], HEADER.radius);
	}
}
