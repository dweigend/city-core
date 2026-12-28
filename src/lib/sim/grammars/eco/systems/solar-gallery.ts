/**
 * Solar gallery (G20): a timber core behind a slender steel gallery. Photovoltaic awnings shade every
 * slab edge, and single bay columns turn into a stair or into shafts of climbing plants.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import {
	alignedFrames,
	buildBackdrop,
	gradedAt,
	recessOf,
	triangleShare
} from '../core/eco-frame.ts';
import {
	type BaySpan,
	type EcoContext,
	type EcoTier,
	rollOf,
	type StoreyBand
} from '../core/eco-layout.ts';
import { type EcoTopology, resolveTopology } from '../eco-params.ts';
import { buildAwning } from './solar-gallery-awning.ts';
import { type GalleryUse, galleryUse } from './solar-gallery-columns.ts';
import {
	buildCore,
	buildRailing,
	buildSteelFrame,
	type GalleryFrame
} from './solar-gallery-frame.ts';
import { buildGalleryGround } from './solar-gallery-ground.ts';
import { buildClimbers, buildShaft, buildStair } from './solar-gallery-shafts.ts';

const DEGREE = Math.PI / 180;
/** Slope of the awnings at the slab edges. */
const EDGE_TILT = 25 * DEGREE;
/** Setback of the awnings below the floor above. */
const EDGE_DROP = 0.2;
/** Target width of a module. */
const MODULE = 2.4;
/** Triangles per storey bay at LOD 0 below which the gallery drops its small parts. */
const MIN_ROOM = 125;
/** Height shares of the shading awnings below a storey: a single one, and a double tier. */
const SINGLE_TIER = [0.72] as const;
const DOUBLE_TIER = [0.8, 0.5] as const;
/** Fall of the merged awnings at LOD 2, in meters. */
const DISTANT_DROPS = { vertical: 0.3, diamond: 0.62 } as const;

/** Builds core, gallery, awnings and special columns on every dressed wall. */
export function buildSolarGallery(context: EcoContext, tier: EcoTier): void {
	const { depth, solid } = context.params;
	const topology = resolveTopology(context.params);
	for (const wall of alignedFrames(context, tier)) {
		const bay = { width: wall.bays[0].width, height: tier.facadeStoreys[0].height };
		const frame: GalleryFrame = {
			...wall,
			inset: recessOf(wall, 0.72 + 0.26 * depth),
			front: Math.min(0.45 + 0.2 * depth, tier.outReach * 0.6),
			post: 0.035 + 0.05 * solid,
			isTight: triangleShare({ ...wall, context: { ...context, lod: 0 } }, bay) < MIN_ROOM
		};
		if (context.lod === 2) buildDistantGallery(frame, topology);
		else buildGallery(frame, topology);
	}
}

function buildGallery(frame: GalleryFrame, topology: EcoTopology): void {
	const { context, tier, bays, wall } = frame;
	const { facadeStoreys } = tier;
	const useOf = (bay: BaySpan, storey: StoreyBand) => galleryUse(frame, topology, bay, storey);
	buildCore(frame);
	buildSteelFrame(
		frame,
		bays.filter((bay) => useOf(bay, facadeStoreys[0]) === 'stair')
	);
	buildGalleryGround(frame);
	for (const storey of facadeStoreys.filter(({ isGlazed }) => isGlazed)) {
		buildRailing(frame, storey);
		if (context.lod > 0) {
			// One row around the whole building replaces the graded modules.
			const y = storey.y1 - EDGE_DROP;
			const row = { x0: 0, x1: wall.width, count: 1, y, length: edgeLength(frame) };
			buildAwning(frame, { ...row, tilt: EDGE_TILT });
		}
		for (const bay of bays) buildBay(frame, bay, storey, useOf(bay, storey));
	}
}

/** Slab-edge awning of a bay and whatever its column holds. */
function buildBay(frame: GalleryFrame, bay: BaySpan, storey: StoreyBand, use: GalleryUse): void {
	const { context, tier } = frame;
	if (context.lod === 0) {
		const length = gradedAt(frame, edgeLength(frame), [bay.x, storey.y1], [0.45, 1.5]);
		const row = { x0: bay.x0, x1: bay.x1, count: moduleCount(frame, bay) };
		buildAwning(frame, { ...row, y: storey.y1 - EDGE_DROP, length, tilt: EDGE_TILT });
	}
	if (use === 'stair') {
		// The last flight would end below the closed roof.
		if (storey.y1 < tier.height - 1e-3) buildStair(frame, bay, storey);
	} else if (use === 'shaft') buildShaft(frame, bay, storey);
	else if (use === 'trellis') buildClimbers(frame, bay, storey, 0.7);
	else buildShading(frame, bay, storey, use);
}

function edgeLength({ context }: GalleryFrame): number {
	return 0.62 + 0.2 * context.params.depth;
}

/** Modules side by side in front of a bay; tight budgets merge them. */
function moduleCount({ isTight, opaque }: GalleryFrame, { width }: BaySpan): number {
	return isTight || opaque.lod > 0 ? 1 : Math.max(1, Math.round(width / MODULE));
}

/** Operable awnings within a storey; sun and activity decide which bays lower them, and how far. */
function buildShading(
	frame: GalleryFrame,
	bay: BaySpan,
	{ index, y0, height }: StoreyBand,
	use: GalleryUse
): void {
	const { context, tier, wall, isTight } = frame;
	const { activity, depth } = context.params;
	const isDouble = use === 'awnings';
	const isPaired = isDouble && (context.lod === 0 || !isTight);
	const exposure = (isDouble ? 1 : 0.55) + 0.55 * wall.sunDot;
	const demand = gradedAt(frame, activity * exposure, [bay.x, y0]);
	if (rollOf(tier, 'shade', `${bay.key}/${index}`) >= demand) return;
	for (const share of isPaired ? DOUBLE_TIER : SINGLE_TIER) {
		const tilt = (12 + 34 * activity) * DEGREE;
		const row = { x0: bay.x0, x1: bay.x1, count: moduleCount(frame, bay) };
		const length = 0.55 + 0.18 * depth;
		buildAwning(frame, { ...row, y: y0 + share * height, length, tilt });
	}
}

/** Awnings as wedges on procedural cells; green strips mark the planted shafts. */
function buildDistantGallery(frame: GalleryFrame, topology: EcoTopology): void {
	const { context, tier, wall, opaque, bays, front } = frame;
	const drop = DISTANT_DROPS[topology === 'diamond' ? 'diamond' : 'vertical'];
	const { metal, spandrel, accent } = MaterialRole;
	const reach = Math.min(front + 0.3 + edgeLength(frame) * 0.6, tier.outReach);
	buildBackdrop(frame, 0);
	opaque.paint(0.45, 0.97, 0.95);
	for (const { y1 } of tier.facadeStoreys) {
		opaque.sweep([metal, spandrel, null], [0, wall.width], () => [
			[0, y1 - drop - 0.12],
			[reach, y1 - drop],
			[0, y1]
		]);
	}
	const { greenery } = context.params;
	if (greenery === 0) return;
	const [first] = tier.facadeStoreys;
	opaque.paint(0.7, 0.74, 0.92);
	for (const bay of bays.filter((entry) => galleryUse(frame, topology, entry, first) === 'shaft')) {
		const half = bay.width * (0.2 + 0.25 * greenery);
		opaque.panel(accent, bay.x - half, bay.x + half, tier.facadeY0, tier.height, 0.04);
	}
}
