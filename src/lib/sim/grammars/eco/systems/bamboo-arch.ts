/**
 * Bundled bamboo arches (G01): straight bundled piers, parallel arch ribs that end on them, and
 * vertical struts that hand the slab load to the arch.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, type Point2, pathNormal } from '../core/eco-curve.ts';
import { buildDistantFacade } from '../core/eco-distant.ts';
import {
	buildBackdrop,
	type FrameWall,
	frameWalls,
	gradedAt,
	planterDetail,
	recessOf,
	triangleShare
} from '../core/eco-frame.ts';
import {
	type BaySpan,
	clamp,
	type EcoContext,
	type EcoTier,
	rollOf,
	type StoreyGroup
} from '../core/eco-layout.ts';
import { buildDeck, buildMember, buildPlanterBox } from '../core/eco-member.ts';
import { buildBundledPost } from '../core/eco-organs.ts';
import { resolveTopology } from '../eco-params.ts';
import { type ArchOpening, archHeight, archPath } from './bamboo-arch-curve.ts';
import { buildSpandrel } from './bamboo-arch-spandrel.ts';

/** Members of one wall in meters. */
interface ArchFrame extends FrameWall {
	readonly isPointed: boolean;
	readonly inset: number;
	/** Radius of the bundled piers. */
	readonly pier: number;
}

/** Height of the tie beams. */
const BEAM = 0.3;
/** Depth of the pier and rib axes. */
const AXIS = -0.12;
/** Triangles from which an arch gets its second rib. */
const MIN_DOUBLE_RIB = 60;
/** Share of the balconies that full `greenery` plants. */
const PLANTED = 0.8;
/** Triangles per storey of a module that windows, piers and planters need at LOD 0 and 1. */
const RESERVE = [62, 29, 0] as const;

/** Builds piers, arches, struts, tie beams and planted balconies on every dressed wall. */
export function buildBambooArch(context: EcoContext, tier: EcoTier): void {
	const { depth, solid, bay } = context.params;
	const isPointed = resolveTopology(context.params) === 'ovoid';
	for (const frame of frameWalls(context, tier)) {
		const pier = (0.12 + 0.26 * solid) * clamp(bay / 5, 0.8, 1.35);
		const arches = { ...frame, isPointed, pier, inset: recessOf(frame, 0.3 + depth * 0.8) };
		if (context.lod === 2) {
			const reach = 0.15 + 0.25 * depth;
			buildDistantFacade(frame, { reach, drop: isPointed ? 0.9 : 0.6, pilaster: pier });
		} else buildWall(arches);
	}
}

function buildWall(frame: ArchFrame): void {
	const { context, tier, opaque, inset, pier, borders, groups, cells } = frame;
	buildBackdrop(frame, inset);
	for (const x of borders) buildPier(frame, x);
	for (const storey of tier.facadeStoreys) {
		const isTie = groups.some(({ y1 }) => y1 === storey.y1);
		buildDeck(opaque, {
			y0: storey.y1 - BEAM,
			y1: storey.y1,
			back: -inset,
			front: isTie ? 0.14 : AXIS - pier * 0.6,
			role: MaterialRole.timber
		});
	}
	for (const { bay, group } of cells) {
		if (context.lod === 0) buildArch(frame, bay, group);
		else buildCoarseArch(frame, bay, group);
		buildBalconies(frame, bay, group);
	}
}

function buildPier({ context, tier, opaque, pier }: ArchFrame, x: number): void {
	const [foot, head]: Point[] = [
		[x, tier.facadeY0, AXIS],
		[x, tier.height, AXIS]
	];
	if (context.lod > 0) opaque.tube(MaterialRole.timber, [foot, head], pier, 4);
	else
		buildBundledPost(opaque, { foot, head, radius: pier, poles: context.params.order > 1 ? 5 : 3 });
}

/** Parallel ribs per arch and the struts that stand on them. */
function buildArch(frame: ArchFrame, bay: BaySpan, group: StoreyGroup): void {
	const { opaque, pier } = frame;
	const budget = roomFor(frame, bay, group);
	const sides = budget > 260 ? 6 : 3;
	const segments = clamp(Math.floor((budget * 0.6) / (4 * sides)), 6, 12);
	const radius = pier * (sides === 3 ? 0.38 : 0.34);
	const inner = archPath(openingOf(frame, bay, group, pier * 0.5), segments);
	// Feet stay in their bay: at a building corner the next wall springs at another height.
	const outer = inner.map((_, i): Point2 => {
		const [x, y] = offsetPoint(inner, i, radius * 2.1);
		return [clamp(x, bay.x0 + radius, bay.x1 - radius), y];
	});
	const ribs = budget > MIN_DOUBLE_RIB ? [outer, inner] : [outer];
	opaque.paint(0.55, 0.1, 0.92);
	for (const rib of ribs) {
		buildMember(opaque, { path: rib.map(([x, y]): Point => [x, y, AXIS]), radius, sides });
	}
	const pairs = clamp(Math.floor((budget * 0.3) / 16), 0, 8);
	buildStruts(frame, outer, group.y1 - BEAM, pairs);
}

/** Pairs of vertical struts between the outer rib and the tie beam at height `top`. */
function buildStruts(
	{ opaque, pier }: ArchFrame,
	rib: readonly Point2[],
	top: number,
	pairs: number
): void {
	const half = pier * 0.28;
	const [start, end] = [rib[0][0], rib[rib.length - 1][0]];
	opaque.paint(0.35, 0.1, 0.85);
	for (let i = 0; i < pairs * 2; i++) {
		const share = (Math.floor(i / 2) + 1) / (pairs + 1) / 2;
		const x = start + (end - start) * (i % 2 === 0 ? share : 1 - share);
		const y0 = archHeight(rib, x);
		// Near the crown the rib itself carries the beam.
		if (top - y0 < 0.12) continue;
		const path: Point[] = [
			[x, y0 - 0.02, AXIS],
			[x, top + 0.02, AXIS]
		];
		buildMember(opaque, { path, radius: half, sides: 3 });
	}
}

/** Solid spandrel, the coarse form of ribs and struts. */
function buildCoarseArch(frame: ArchFrame, bay: BaySpan, group: StoreyGroup): void {
	const { opaque, inset, bays } = frame;
	const opening = openingOf(frame, bay, group, 0);
	const springOf = (edge: 'x0' | 'x1', x: number) => {
		const next = bays.find((other) => Math.abs(other[edge] - x) < 1e-4);
		return next ? openingOf(frame, next, group, 0).y0 : opening.top;
	};
	buildSpandrel(opaque, {
		opening,
		segments: clamp(Math.round(roomFor(frame, bay, group) / 5), 3, 10),
		z: [-inset, AXIS],
		springs: [springOf('x1', bay.x0), springOf('x0', bay.x1)]
	});
}

/** Planters on the balconies; `greenery` decides how many bays are planted. */
function buildBalconies(frame: ArchFrame, bay: BaySpan, { storeys }: StoreyGroup): void {
	const { context, tier, opaque, inset, pier } = frame;
	const { greenery } = context.params;
	const detail = planterDetail(frame);
	const front = AXIS - pier * 0.7;
	for (const { index, y0 } of storeys) {
		if (rollOf(tier, 'balcony', `${bay.key}/${index}`) >= greenery * PLANTED) continue;
		const columns = [bay.x0 + pier, bay.x1 - pier];
		const back = Math.max(-inset, front - 0.5);
		const y1 = y0 + 0.35 + 0.2 * greenery;
		buildPlanterBox(opaque, { columns, front, back, y0, y1, greenery }, detail);
	}
}

/** Triangles left for one arch after windows, piers, beams and planters. */
function roomFor(frame: ArchFrame, { width }: BaySpan, { height, storeys }: StoreyGroup): number {
	return triangleShare(frame, { width, height }) - RESERVE[frame.context.lod] * storeys.length;
}

function openingOf(
	frame: ArchFrame,
	{ x0, x1, x }: BaySpan,
	{ y0, y1, height }: StoreyGroup,
	margin: number
): ArchOpening {
	const { context, isPointed, pier } = frame;
	const top = y1 - BEAM;
	const share = gradedAt(frame, 0.42 + 0.42 * context.params.activity, [x, y0], [0.3, 0.88]);
	// The outer rib touches the beam at the crown.
	const crown = top - (context.lod === 0 ? pier : 0.05);
	const rise = share * (height - BEAM - pier);
	return { x0: x0 + margin, x1: x1 - margin, y0: crown - rise, rise, top, isPointed };
}

function offsetPoint(path: readonly Point2[], i: number, distance: number): Point2 {
	const [nx, ny] = pathNormal(path, i, false);
	return [path[i][0] + nx * distance, path[i][1] + ny * distance];
}
