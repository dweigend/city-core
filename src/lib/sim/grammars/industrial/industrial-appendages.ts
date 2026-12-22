/** Parts attached to a wall: canopies, louvers, railed galleries and legs under an overhang. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { mitreOffset, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import { PAINTS, paintOf } from './industrial-mesh.ts';
import { convertSlant, type OpeningPlan, paneHalfWidth } from './industrial-opening-plan.ts';
import * as sections from './industrial-sections.ts';
import type { SurfaceBand, TierSite } from './industrial-tier-site.ts';
import { edgeWidth, neighbors, range } from './industrial-topology.ts';

const { atHeight, moved, UP } = sections;
type RunJoints = sections.RunJoints;
type WallEdge = sections.WallEdge;

/** Canopy slab in meters. Its tie-rods start `tieSetback` behind the front edge. */
const CANOPY = { depth: 0.18, maxReach: 2.6, tieSetback: 0.2, tie: [0.055, 0.055] } as const;

/** Preferred storey band of a gallery as a share of the tier height. */
const LEVEL = { lower: 0, mid: 0.5, upper: 1 } as const;
/** Front of a gallery deck. The gap behind the deck clears the deepest corner rib face. */
const REACH = 1.24;
const DECK = { span: [0.34, REACH], height: 0.1, margin: 0.46 } as const;
/** Knee rail and handrail as tone and elevation above the deck. */
const RAILS = [['metal', 0.62] as const, ['accent', 1.12] as const];
const RAIL = { size: 0.065, span: [REACH - 0.0925, REACH - 0.0275] } as const;
/** Railing posts: axis, top, target spacing and smallest distance to a corner or end post. */
const POST = { size: 0.055, axis: REACH - 0.06, top: 1.1875, pitch: 1.5, gap: 0.4 } as const;
/** Brackets with the drop of their feet below the deck and the narrowest field between two. */
const BRACKET = { size: [0.085, 0.085], reach: REACH - 0.1, drop: 1.05, minField: 1.6 } as const;

/** Column section, its axis in front of the shoulder, half its wall lane and its base plate. */
const COLUMN = { size: 0.18, offset: 0.16, lane: 0.16 } as const;
const PLATE = { side: 0.38, height: 0.08 } as const;
/** Farthest belt from the shoulder that hides the column heads, and their overlap with it. */
const BELT = { reach: 1, drop: 0.05 } as const;
/** Section of the struts back to the wall, and their shortest and longest reach in meters. */
const STRUT = { size: [0.1, 0.1], min: 0.45, max: 2.4 } as const;
/** Smallest overhang, most supported edges, and reach at which a column joins the base. */
const SUPPORT = { overhang: 0.08, edges: 8, fabric: 0.45 } as const;

/** Hangs a loading canopy over a gate. A twin portal on an even bay count shares one. */
export function emitCanopy({ course, center: portal, top, width: door }: OpeningPlan): void {
	const { site, edge, bays, bottom, height } = course;
	const { members, tier } = site;
	const y = bottom + top * height + 0.2;
	const wall = site.wall(edge, y);
	const twin = Math.abs(portal - 0.5) * bays < 0.75 && bays % 2 === 0;
	const center = twin ? 0.5 : portal;
	const opening = door + (twin ? wall.width / bays : 0);
	const width = Math.min(opening + 0.72, wall.width * (2 * Math.min(center, 1 - center)) - 0.15);
	const anchorY = Math.min(y + 1.45, tier.volume.topY - 0.08);
	const reach = Math.min(CANOPY.maxReach, width);
	const half = width / 2 / wall.width;
	const span = [center - half, center + half] as const;
	const extent = { bottom: y - 0.1, top: Math.max(y + 0.1, anchorY + 0.06), span };
	if (width < opening || !site.claim(edge, { ...extent, near: 0, far: reach + 0.1 })) return;
	const slab = [width, CANOPY.depth] as const;
	members.box(wall.point(center), wall.point(center, reach), wall.tangent, slab, PAINTS.trim);
	if (!members.shows('fittings') || anchorY < y + 0.25) return;
	const anchor = site.wall(edge, anchorY);
	const margin = Math.min(0.5, 0.08 / anchor.width);
	for (const sign of [-1, 1]) {
		const front = wall.point(center, reach - CANOPY.tieSetback, CANOPY.depth / 2);
		// The pier axes beside the portal bays are the nearest wall without glass.
		const pier = center + (sign * (twin ? 1 : 0.5)) / bays;
		const head = anchor.point(Math.min(1 - margin, Math.max(margin, pier)));
		members.box(moved(front, wall.tangent, sign * width * 0.38), head, UP, CANOPY.tie);
	}
}

/** Fills an opening with ventilation blades whose lit upper faces show from the street. */
export function emitLouvers(plan: OpeningPlan): void {
	const { course, height, center, depth, slant } = plan;
	const blades = Math.min(12, Math.max(2, Math.ceil(height / 0.32)));
	const size = [Math.min(0.23, height / blades), 0.027] as const;
	for (const i of range(blades)) {
		const t = ((i + 0.5) / blades) * height;
		const { position } = course.vertex(center, convertSlant(slant, t, 't'), depth * 0.7);
		const middle = new Vector3(...position);
		const { tangent, outward } = course.site.wall(course.edge, middle.y);
		const half = paneHalfWidth(plan, t) * 0.94;
		const [start, end] = [-half, half].map((across) => moved(middle, tangent, across));
		course.site.members.box(start, end, moved(UP, outward, -1.35), size, paintOf('roof', 'matte'));
	}
}

/** Adds gallery decks with brackets and near-view rails, and returns their elevation. */
export function emitCatwalk(site: TierSite): number | undefined {
	const { members, params } = site;
	if (params.catwalk === 'off' || members.lod === 2) return;
	const levels = site.preferredLevels(LEVEL[params.catwalk]);
	const band = { near: 0, far: REACH + 0.07 };
	const run = site.claimRun(levels, (y) => ({ ...band, bottom: y - 1.15, top: y + 1.16 }));
	if (!run) return;
	for (const edge of run.edges) {
		const wall = site.wall(edge, run.y);
		const joints = site.joints(wall, run.edges, DECK.margin, REACH);
		members.band(wall.band(DECK.span, joints), DECK.height, 'metal');
		emitBrackets(site, wall, joints);
		if (members.shows('fixtures')) emitRailing(site, wall, joints);
	}
	return run.y;
}

/** Raking brackets on the pier axes between windows, on shared corners and at open ends. */
function emitBrackets(site: TierSite, wall: WallEdge, [start, end]: RunJoints): void {
	const { tier, members } = site;
	const { size, reach } = BRACKET;
	const lower = site.wall(wall.edge, Math.max(tier.volume.bottomY, wall.y - BRACKET.drop));
	const fields = site.bays(wall.edge, wall.width, BRACKET.minField);
	const axes = range(fields - 1).map((i) => (i + 1) / fields);
	const inset = size[0] / wall.width;
	if (end !== 'mitre') axes.push(1 - Math.min(0.45, end / wall.width) - inset);
	if (start !== 'mitre') axes.push(Math.min(0.45, start / wall.width) + inset);
	for (const u of axes) members.box(lower.point(u), wall.point(u, reach), wall.tangent, size);
	if (start !== 'mitre') return;
	const [foot, head] = [lower.point(0), wall.mitre(0, reach)];
	members.box(foot, head, head.clone().sub(foot).cross(UP).normalize(), size);
}

/** Mitred rails around the run on end and bay posts; a shared mitre corner gets one post. */
function emitRailing(site: TierSite, wall: WallEdge, joints: RunJoints): void {
	const { members } = site;
	const { tangent, width, y } = wall;
	for (const [tone, rise] of RAILS) {
		members.band(wall.band(RAIL.span, joints), RAIL.size, tone, DECK.height + rise - RAIL.size / 2);
	}
	const post = (point: Vector3, side: Vector3) => {
		const foot = moved(point, UP, DECK.height);
		members.box(foot, foot.clone().setY(y + POST.top), side, [POST.size, POST.size]);
	};
	const [start, end] = wall.run(POST.axis, sections.setBack(joints, POST.size / 2));
	post(start, joints[0] === 'mitre' ? start.clone().sub(wall.point(0)) : tangent);
	if (joints[1] !== 'mitre') post(end, tangent);
	const bays = site.bays(wall.edge);
	const fields = bays * Math.max(1, Math.round(width / bays / POST.pitch));
	for (const i of range(fields).slice(1)) {
		const point = wall.point(i / fields, POST.axis);
		const gaps = [point.clone().sub(start).dot(tangent), end.clone().sub(point).dot(tangent)];
		if (Math.min(...gaps) > POST.gap) post(point, tangent);
	}
}

/** Supports the widest section of an overhanging tier where the wall below is free. */
export function emitHortonLegs(site: TierSite): void {
	const { reference, profile, shoulder, storeys, volume } = site.tier;
	if (site.members.lod === 2 || shoulder <= volume.bottomY + 1) return;
	if (ringMeanRadius(reference) - ringMeanRadius(profile[0].ring) < SUPPORT.overhang) return;
	const distance = (y: number) => Math.abs(y - shoulder);
	const [belt = Infinity] = storeys.slice(1, -1).sort((a, b) => distance(a) - distance(b));
	const head = distance(belt) <= BELT.reach ? belt - BELT.drop : shoulder;
	const count = reference.length;
	let stride = Math.max(1, Math.round(count / SUPPORT.edges));
	while (count % stride) stride--;
	// Rib axes on both sides of every stride-th edge, so the legs mirror about an edge's middle.
	const edges = range(count / stride).map((i) => i * stride);
	const vertices = new Set(edges.flatMap((edge) => [edge, (edge + 1) % count]));
	for (const vertex of vertices) emitColumn(site, vertex, head);
}

/** One column on a rib axis with its base plate and struts, if both adjoining lanes are free. */
function emitColumn(site: TierSite, vertex: number, head: number): void {
	const { tier, members } = site;
	const { reference, storeys } = tier;
	const { bottomY } = tier.volume;
	const [previous] = neighbors(reference, vertex);
	const axis = (y: number) => atHeight(mitreOffset(reference, vertex, COLUMN.offset), y);
	const wall = (y: number) => site.wall(vertex, y).point(0);
	const reach = (y: number) => axis(y).distanceTo(wall(y));
	// Reservations per profile segment, up to where the column joins the wall relief.
	const levels = [bottomY, ...tier.folds(bottomY, head), head].map((y) => ({ y, far: reach(y) }));
	const bands = levels.slice(1).flatMap(({ y: top, far: near }, i) => {
		const { y: bottom, far } = levels[i];
		return far > SUPPORT.fabric
			? [{ bottom, top, near: near - COLUMN.size, far: far + COLUMN.size }]
			: [];
	});
	const lane = COLUMN.lane / edgeWidth(reference, vertex);
	const after = bands.map((band): SurfaceBand => ({ ...band, span: [0, lane] }));
	const before = bands.map((band): SurfaceBand => ({ ...band, span: [1 - lane, 1] }));
	if (!site.isFree(vertex, ...after) || !site.claim(previous, ...before)) return;
	site.claim(vertex, ...after);
	const foot = axis(bottomY);
	const radial = foot.clone().sub(atHeight(reference[vertex], bottomY)).normalize();
	members.box(foot, axis(head), radial, [COLUMN.size, COLUMN.size]);
	if (members.lod !== 0) return;
	const plate = [PLATE.side, PLATE.side] as const;
	members.box(foot, axis(bottomY + PLATE.height), radial, plate, paintOf('metal', 'matte'));
	for (const y of storeys.slice(1).filter((level) => level < head)) {
		const spans = reach(y) > STRUT.min && reach(y) < STRUT.max;
		if (spans) members.box(wall(y), axis(y), UP, STRUT.size);
	}
}
