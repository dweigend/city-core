/** Special columns of the solar gallery: zigzag timber stairs and braced shafts of climbing plants. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { type BaySpan, clamp, rollOf, type StoreyBand } from '../core/eco-layout.ts';
import { buildMember, buildPlanterBox } from '../core/eco-member.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';
import { type GalleryFrame, LANDING, STEEL, TREAD, WELL } from './solar-gallery-frame.ts';

const STEPS = 9;
/** Height of a flight below its steps. */
const WAIST = 0.26;
/** `matMeta.y` of accents below one half is red, above it green. */
const RED = 0.2;
const LEAVES = 0.74;
/** Depth of the climbing plane behind the front. */
const TRELLIS = 0.36;
/** Columns and rows of a leaf curtain at LOD 0, 1 and 2. */
const CURTAIN = [
	[5, 3],
	[2, 2],
	[1, 1]
] as const;
const TIGHT_CURTAIN = [4, 2] as const;

/** Builds one flight; the direction alternates from storey to storey. */
export function buildStair(frame: GalleryFrame, bay: BaySpan, storey: StoreyBand): void {
	const { opaque, front } = frame;
	const isRight = storey.index % 2 === 0;
	const [y0, rise] = [storey.y0 + TREAD, storey.height];
	const [from, to] = [bay.x0 + LANDING, bay.x1 - LANDING];
	const place = (t: number, y: number) =>
		new Vector2(isRight ? from + (to - from) * t : to - (to - from) * t, y);
	const [z0, z1] = [front - WELL + 0.12, front - 0.16];
	const steps = opaque.lod === 0 ? STEPS : 1;
	const treads = Array.from({ length: steps }, (_, i) => {
		const y = y0 + ((i + 1) / steps) * rise;
		return steps === 1 ? [place(1, y)] : [place(i / steps, y), place((i + 1) / steps, y)];
	}).flat();
	const waist = WAIST / rise;
	const outline = [
		place(1, y0 + rise - WAIST),
		...treads.toReversed(),
		place(0, y0),
		place(waist, y0)
	];
	opaque.paint(0.7, 0.1, 0.9);
	buildFlight(opaque, isRight ? outline : outline.toReversed(), z0, z1);
	if (opaque.lod > 0) return;
	const rail = [0, 1].map((t): Point => [place(t, 0).x, y0 + t * rise + 1, z1]);
	buildMember(opaque, { path: rail, radius: 0.05, sides: 4, role: MaterialRole.timber });
}

/** Extrudes the counterclockwise outline of a flight between two planes. */
function buildFlight(
	surface: OrganicSurface,
	outline: Vector2[],
	back: number,
	front: number
): void {
	const role = MaterialRole.timber;
	const ring = (z: number) => outline.map(({ x, y }): Point => [x, y, z]);
	const [inner, outer] = [ring(back), ring(front)];
	const triangles = ShapeUtils.triangulateShape(outline, []);
	for (const [a, b, c] of triangles) surface.quad(role, ...inner[c], ...inner[b], ...inner[a]);
	surface.loft(
		role,
		[
			[...inner, inner[0]],
			[...outer, outer[0]]
		],
		true
	);
	for (const [a, b, c] of triangles) surface.quad(role, ...outer[a], ...outer[b], ...outer[c]);
}

/** Builds a planted shaft: planter, wires with climbers and red cross bracing. */
export function buildShaft(frame: GalleryFrame, bay: BaySpan, storey: StoreyBand): void {
	const { opaque, front, post } = frame;
	const [y0, y1] = [storey.y0 + TREAD, storey.y1 - 0.15];
	const [x0, x1] = [bay.x0 + post, bay.x1 - post];
	buildClimbers(frame, bay, storey, 1);
	opaque.paint(RED, 0.1, 0.95);
	// Far away, one brace per storey zigzags up the shaft.
	const sides = opaque.lod === 0 ? [0, 1] : [storey.index % 2];
	for (const side of sides) {
		const depth = front - 0.12 + side * 0.04;
		const path = [
			[side === 0 ? x0 : x1, y0],
			[side === 0 ? x1 : x0, y1]
		] as const;
		opaque.rib(MaterialRole.accent, path, { half: 0.04, back: depth, front: depth + 0.04 });
	}
}

/** Builds a planter with wires and a leaf curtain; `share` scales the height of the plants. */
export function buildClimbers(
	frame: GalleryFrame,
	bay: BaySpan,
	storey: StoreyBand,
	share: number
): void {
	const { ctx, opaque, front, post, isTight } = frame;
	const { greenery } = ctx.params;
	const y0 = storey.y0 + TREAD;
	const columns = [bay.x0 + post + 0.05, bay.x1 - post - 0.05];
	const box = { columns, front: front - 0.08, back: front - 0.5, y0, y1: y0 + 0.4, greenery };
	buildPlanterBox(opaque, { ...box, role: MaterialRole.trim }, opaque.lod === 0 ? 'box' : 'bed');
	if (greenery > 0) buildCurtain(frame, bay, storey, share);
	if (opaque.lod > 0 || isTight) return;
	opaque.paint(0.3, STEEL, 0.9);
	for (const place of [0.3, 0.7]) {
		const x = bay.x0 + place * bay.width;
		const wire = [
			[x, y0 + 0.35],
			[x, storey.y1 - 0.15]
		] as const;
		opaque.rib(MaterialRole.metal, wire, { half: 0.012, back: front - 0.22, front: front - 0.2 });
	}
}

/** Bulging sheet of leaves with ragged edges in front of a flat back. */
function buildCurtain(
	{ ctx, tier, opaque, front, post, isTight }: GalleryFrame,
	bay: BaySpan,
	{ index, y0, height }: StoreyBand,
	share: number
): void {
	const { greenery } = ctx.params;
	const [columns, rows] = opaque.lod === 0 && isTight ? TIGHT_CURTAIN : CURTAIN[opaque.lod];
	const roll = (kind: string, c: number, r = 0) =>
		rollOf(tier, kind, `${bay.key}/${index}/${c}/${r}`);
	const half = (bay.width / 2 - post - 0.06) * Math.min(1, 0.55 + 0.6 * greenery);
	const back = front - TRELLIS - 0.05;
	const foot = y0 + 0.35;
	const place = (c: number, r: number): Point => {
		const reach = (height - 0.55) * share * clamp(0.3 + greenery, 0.3, 1);
		const isSide = c === 0 || c === columns;
		const isEdge = isSide || r === rows;
		const inward = isSide ? 0.22 * roll('side', c, r) * (c === 0 ? 1 : -1) : 0;
		const x = bay.x + half * ((2 * c) / columns - 1 + inward);
		const y = foot + (reach * r * (1 - 0.32 * roll('crown', c))) / rows;
		return [x, y, isEdge ? back : back + 0.08 + 0.2 * roll('leaf', c, r)];
	};
	const row = (r: number) => Array.from({ length: columns + 1 }, (_, c) => place(c, r));
	const sheet = Array.from({ length: rows + 1 }, (_, r) => row(r));
	opaque.paint(0.6 + 0.35 * roll('leaves', 0), LEAVES, 0.92);
	opaque.loft(MaterialRole.accent, sheet);
	const flat = (r: number) => sheet[r].map(([x, y]): Point => [x, y, back]);
	opaque.loft(MaterialRole.accent, [flat(rows), flat(0)]);
}
