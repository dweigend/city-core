/** Braced bamboo frames with perforated metal balconies that flank the brick wave. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { gradedAt } from '../core/eco-frame.ts';
import { type BaySpan, rollOf, type StoreyBand } from '../core/eco-layout.ts';
import { buildMember } from '../core/eco-member.ts';
import type { WaveFrame } from './brick-wave-contour.ts';
import { buildBed } from './brick-wave-planting.ts';
import type { ZoneRun } from './brick-wave-zones.ts';

/** `matMeta.yz` of warm yellow perforated metal. */
const MESH_TINT = 0.75;
const MESH = 0.86;
/** `matMeta.z` of split bamboo. */
const BAMBOO = 0.5;
const PARAPET = 0.98;
const SHEET = 0.04;
/** Gap between two sheets of a balcony. */
const JOINT = 0.03;
const DECK = 0.16;
/** Room from which a bay affords paired posts and a head beam. */
const RICH_ROOM = 125;

/** Builds the balcony, its bamboo posts and the bracing of every bay in a run. */
export function buildBracedFrames(frame: WaveFrame, run: ZoneRun): void {
	const { opaque, reach } = frame;
	const { storey, bays, x0, x1 } = run;
	const { y0 } = storey;
	const front = gradedAt(frame, 0.3 + 0.75 * reach, [(x0 + x1) / 2, y0], [0.3, reach * 1.2 + 0.2]);
	if (opaque.lod === 0) buildDeckedBalcony(frame, run, front);
	else buildFoldedBalcony(frame, run, front);
	for (const bay of bays) {
		plantBalcony(frame, storey, bay, front);
		buildBracing(frame, storey, bay, front - 0.2);
	}
	const last = bays[bays.length - 1].x1;
	for (const x of [...bays.map((bay) => bay.x0), last]) buildPost(frame, storey, x, front - 0.2);
}

/** Timber deck behind separate perforated sheets. */
function buildDeckedBalcony(frame: WaveFrame, run: ZoneRun, front: number): void {
	const { opaque, inset } = frame;
	const { storey, bays, x0, x1 } = run;
	const { y0 } = storey;
	const { timber, trim } = MaterialRole;
	opaque.paint(0.45, 0.1, 0.85);
	opaque.sweep([timber, timber, trim, null], [x0, x1], () => [
		[-inset, y0 - DECK],
		[front - SHEET, y0 - DECK],
		[front - SHEET, y0 + 0.03],
		[-inset, y0 + 0.03]
	]);
	for (const bay of bays) buildParapet(frame, storey, bay, front);
	buildReturns(frame, run, front);
}

/** Deck and parapet as one folded sheet, the coarse form at LOD 1. */
function buildFoldedBalcony({ opaque, inset }: WaveFrame, run: ZoneRun, front: number): void {
	const { y0 } = run.storey;
	const { timber, metal } = MaterialRole;
	opaque.paint(MESH_TINT, MESH, 0.95);
	opaque.sweep([timber, metal, metal, timber, null], [run.x0, run.x1], () => [
		[-inset, y0 - DECK],
		[front, y0 - DECK],
		[front, y0 + PARAPET],
		[front - SHEET, y0 + 0.03],
		[-inset, y0 + 0.03]
	]);
}

/** One or two perforated sheets in front of the deck. */
function buildParapet(
	{ opaque, detail }: WaveFrame,
	{ y0 }: StoreyBand,
	{ x0, width }: BaySpan,
	front: number
): void {
	const count = detail.room < RICH_ROOM ? 1 : 2;
	const pitch = width / count;
	opaque.paint(MESH_TINT, MESH, 0.97);
	for (let i = 0; i < count; i++) {
		opaque.wallBox(MaterialRole.metal, {
			x0: x0 + i * pitch + JOINT,
			x1: x0 + (i + 1) * pitch - JOINT,
			y0: y0 - DECK - 0.06,
			y1: y0 + PARAPET,
			z0: front - SHEET,
			z1: front
		});
	}
}

/** Planting that grows over the parapet in part of a bay. */
function plantBalcony(
	{ context, tier, opaque }: WaveFrame,
	{ y0, index }: StoreyBand,
	{ key, x0, width }: BaySpan,
	front: number
): void {
	const { greenery } = context.params;
	const roll = rollOf(tier, 'bed', `${key}/${index}`);
	if (roll >= greenery * 1.4) return;
	const half = width * (0.2 + 0.24 * greenery);
	const x = x0 + width / 2 + (roll - 0.5) * (width - 2 * half) * 0.8;
	const bed = { x0: x - half, x1: x + half, back: front - 0.75, front: front - SHEET - 0.02 };
	buildBed(opaque, { ...bed, y: y0 + PARAPET - 0.25, rise: 0.3 + 0.65 * greenery });
}

/** Crossed bamboo poles behind the balcony; a high activity leans them closer to the posts. */
function buildBracing(
	frame: WaveFrame,
	{ y0, y1 }: StoreyBand,
	{ x, width }: BaySpan,
	z: number
): void {
	const { opaque, detail } = frame;
	const { solid, activity } = frame.context.params;
	const spread = width * (0.46 - 0.1 * activity);
	const radius = 0.045 + 0.05 * solid;
	const sides = detail.room < RICH_ROOM ? 3 : 4;
	opaque.paint(0.7, BAMBOO, 0.95);
	for (const side of [-1, 1]) {
		const depth = z + side * radius;
		const path: Point[] = [
			[x - side * spread, y0, depth],
			[x + side * spread * (0.2 + 0.8 * (1 - activity)), y1 - DECK, depth]
		];
		buildMember(opaque, { path, radius, sides });
	}
	if (detail.room < RICH_ROOM) return;
	const y = y1 - DECK - radius;
	const beam: Point[] = [
		[x - width / 2, y, z],
		[x + width / 2, y, z]
	];
	buildMember(opaque, { path: beam, radius, sides });
}

/** Pair of poles on a bay border, or a single one where the budget is tight. */
function buildPost(
	{ context, opaque, detail }: WaveFrame,
	{ y0, y1 }: StoreyBand,
	x: number,
	z: number
): void {
	const radius = 0.055 + 0.05 * context.params.solid;
	const sides = detail.room < RICH_ROOM ? 3 : 5;
	opaque.paint(0.35, BAMBOO, 0.92);
	for (const depth of detail.room < RICH_ROOM ? [z] : [z, z - 0.24]) {
		const path: Point[] = [
			[x, y0, depth],
			[x, y1, depth]
		];
		buildMember(opaque, { path, radius, sides });
	}
}

/** Perforated sheets that close the balcony toward the masonry. */
function buildReturns({ wall, opaque, inset }: WaveFrame, run: ZoneRun, front: number): void {
	const { y0 } = run.storey;
	opaque.paint(MESH_TINT, MESH, 0.9);
	const extent = { y0: y0 - DECK - 0.06, y1: y0 + PARAPET, z0: -inset, z1: front - SHEET };
	const isCorner = (x: number) => wall.facets === 1 && (x <= 0 || x >= wall.width);
	if (!isCorner(run.x0)) {
		opaque.wallBox(MaterialRole.metal, { ...extent, x0: run.x0, x1: run.x0 + SHEET });
	}
	if (!isCorner(run.x1)) {
		opaque.wallBox(MaterialRole.metal, { ...extent, x0: run.x1 - SHEET, x1: run.x1 });
	}
}
