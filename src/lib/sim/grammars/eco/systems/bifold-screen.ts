/**
 * Timber bifold screens (G04): a straight post-and-beam frame with guide tracks. Leaves fold on
 * them toward the posts, so every storey bay opens as far as the field demands.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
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
	type StoreyBand
} from '../core/eco-layout.ts';
import { buildDeck, buildPier, buildPlanterBox } from '../core/eco-member.ts';
import { type EcoTopology, resolveTopology } from '../eco-params.ts';
import { type LeafPattern, leafTriangles } from './bifold-screen-leaf.ts';
import { buildPack, type LeafPack } from './bifold-screen-pack.ts';

/** Depths and member sizes of one wall in meters. */
interface ScreenFrame extends FrameWall {
	readonly pattern: LeafPattern;
	readonly inset: number;
	/** Half width of the posts. */
	readonly post: number;
	/** Axis of the guide tracks. */
	readonly track: number;
}

const LEAF_PATTERNS: Readonly<Partial<Record<EcoTopology, LeafPattern>>> = {
	vertical: 'slats',
	diamond: 'rhombi',
	waffle: 'coffers'
};
const BEAM = 0.32;
/** Share of the bays that full `greenery` plants. */
const PLANTED = 0.7;
/** Triangles of a storey bay from which both leaves of a pair are patterned. */
const MIN_PATTERNED = 72;
/** Reference height behind `RESERVE`. */
const STOREY = 3;
/** Front edge of beams and posts. */
const FRONT = 0.12;
const TRACK = 0.07;
/** Fold angles of closed and of parked leaves in degrees. */
const FOLD_RANGE = [5, 84] as const;
/** Triangles per storey bay for windows, frame, tracks and planters at LOD 0 and 1. */
const RESERVE = [44, 24, 0] as const;

/** Builds the frame, tracks, folded leaves and sill planters on every dressed wall. */
export function buildBifoldScreen(context: EcoContext, tier: EcoTier): void {
	const { depth, solid, bay } = context.params;
	const pattern = LEAF_PATTERNS[resolveTopology(context.params)] ?? 'slats';
	for (const frame of frameWalls(context, tier)) {
		const post = (0.09 + 0.12 * solid) * clamp(bay / 5, 0.8, 1.4);
		if (context.lod === 2) {
			const drop = { slats: 0.5, rhombi: 0.65, coffers: 0.8 }[pattern];
			buildDistantFacade(frame, { reach: 0.2 + 0.2 * depth, drop, pilaster: post * 1.5 });
			continue;
		}
		const inset = recessOf(frame, 0.35 + 0.7 * depth);
		buildWall({ ...frame, pattern, post, inset, track: -0.55 * inset });
	}
}

function buildWall(frame: ScreenFrame): void {
	const { context, tier, opaque, inset, post, track, borders, groups, cells } = frame;
	buildBackdrop(frame, inset, { solid: Math.min(context.params.solid, 0.4), sill: 0.25 });
	const role = MaterialRole.timber;
	opaque.paint(0.62, 0.1, 0.92);
	for (const x of borders) {
		const y = [tier.facadeY0, tier.height] as const;
		buildPier(opaque, { x, half: post, y, z: [-inset, FRONT + 0.03], role });
	}
	for (const { y1 } of tier.facadeStoreys) {
		// Leaves run over whole storey groups, so the slabs between end behind their track.
		const front = groups.some((group) => group.y1 === y1) ? FRONT : track - 0.14;
		buildDeck(opaque, { y0: y1 - BEAM, y1, back: -inset, front, role });
	}
	for (const group of context.lod === 0 ? groups : []) buildTracks(frame, group);
	for (const { bay, group } of cells) {
		buildLeaves(frame, bay, group);
		if (group.index > 0) buildSill(frame, bay, group);
	}
}

/** Lower and upper guide track; the slab and the beam cover their contact faces. */
function buildTracks({ wall, opaque, track }: ScreenFrame, { y0, y1 }: StoreyBand): void {
	const metal = MaterialRole.metal;
	const soffit = y1 - BEAM;
	const [back, front] = [track - 0.05, track + 0.12];
	opaque.paint(0.4, 0.15, 0.85);
	for (const [low, high] of [
		[y0, y0 + TRACK],
		[soffit - TRACK, soffit]
	]) {
		const isLower = low === y0;
		const roles = [isLower ? null : metal, metal, isLower ? metal : null, metal];
		opaque.sweep(roles, [0, wall.width], () => [
			[back, low],
			[front, low],
			[front, high],
			[back, high]
		]);
	}
}

/** Two packages of leaves that fold out in front of their track, parked at the posts. */
function buildLeaves(frame: ScreenFrame, bay: BaySpan, group: StoreyBand): void {
	const { context, tier, opaque, post, pattern, track } = frame;
	const { activity, depth, solid } = context.params;
	const width = bay.width - 2 * post;
	const share = triangleShare(frame, { width: bay.width, height: group.height });
	const room = share - (RESERVE[context.lod] * group.height) / STOREY;
	const wanted = Math.max(1, Math.round(width / (4 * (0.5 + 0.35 * depth))));
	const isFine = context.lod === 0 && room > 4 * wanted * leafTriangles(pattern, 2);
	const pairs = isFine ? wanted : 1;
	const angle = gradedAt(frame, 6 + 76 * activity, [bay.x, group.y0], FOLD_RANGE);
	const pack: LeafPack = {
		pattern,
		solid,
		track,
		drift: rollOf(tier, 'leaf', `${bay.key}/${group.index}`),
		pairs,
		width: width / 2 / pairs,
		angle: (angle * Math.PI) / 180,
		fields: fieldsFor(pattern, room / pairs / 4),
		isLean: room < MIN_PATTERNED,
		y0: group.y0 + TRACK,
		y1: group.y1 - BEAM - TRACK
	};
	buildPack(opaque, pack, bay.x0 + post, 1);
	buildPack(opaque, pack, bay.x1 - post, -1);
}

/** Most fields per leaf within `room` triangles. */
function fieldsFor(pattern: LeafPattern, room: number): number {
	const most = pattern === 'slats' ? 6 : 4;
	let fields = 1;
	while (fields < most && leafTriangles(pattern, fields + 1) <= room) fields++;
	return fields;
}

/** Planter that hangs on the beam below the leaves. */
function buildSill(frame: ScreenFrame, bay: BaySpan, { index, y0 }: StoreyBand): void {
	const { context, tier, opaque, post } = frame;
	const { greenery } = context.params;
	if (rollOf(tier, 'sill', `${bay.key}/${index}`) > greenery * PLANTED) return;
	const spec = {
		columns: [bay.x0 + post, bay.x1 - post],
		front: FRONT + 0.3 + 0.15 * greenery,
		back: FRONT - 0.01,
		y0: y0 - BEAM + 0.02,
		y1: y0 + 0.02,
		greenery: greenery * 0.6
	};
	buildPlanterBox(opaque, spec, planterDetail(frame));
}
