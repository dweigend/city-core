/**
 * Rammed earth (G06): a battered monolithic wall with deep splayed reveals, horizontal ledges that
 * slow down running water, printed clay ribs and planted habitat niches.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildDistantFacade } from '../core/eco-distant.ts';
import {
	type FrameCell,
	type FrameWall,
	frameWalls,
	gradedAt,
	planterDetail,
	recessOf,
	triangleShare
} from '../core/eco-frame.ts';
import { clamp, type EcoContext, type EcoTier, rollOf } from '../core/eco-layout.ts';
import { buildPlanterBox } from '../core/eco-member.ts';
import { halfWidthAt, type Opening, type OpeningKind } from '../core/eco-opening.ts';
import { type EcoTopology, resolveTopology } from '../eco-params.ts';
import { buildReveal, type RevealSpec } from './rammed-earth-reveal.ts';
import { buildRibs } from './rammed-earth-ribs.ts';

/** Wall section and openings of one wall. */
interface EarthFrame extends FrameWall {
	readonly kind: OpeningKind;
	/** Depth of the wall face by height, in meters. */
	readonly faceAt: (y: number) => number;
	/** Depth of the reveals in meters. */
	readonly reveal: number;
}

const KINDS: Readonly<Partial<Record<EcoTopology, OpeningKind>>> = {
	vertical: 'rect',
	arch: 'arch',
	ovoid: 'ovoid'
};
/** Projection of the wall foot, and growth of the batter toward the foot. */
const TOE = 0.16;
const BATTER_POWER = 1.6;
/** Height and projection of the erosion ledges in meters. */
const LEDGE = 0.13;
const LEDGE_REACH = 0.12;
/** Height share of an opening in its storey group, without sill and lintel. */
const CLEAR = 0.74;
/** Height share of the wall below an opening. */
const SILL = 0.15;
/** Largest half width of an opening in bay widths; the ribs stand on the rest. */
const MAX_HALF = 0.34;

/** Triangles per ray of field, splay and pane. */
const RAY_TRIANGLES = 5;
/**
 * Share of the triangles that outlines may spend at LOD 0 and 1; from bays of four meters on, a
 * curved opening keeps the eight rays that make it look round.
 */
const RAY_SHARE = [0.55, 1.3, 0] as const;

/** Builds the battered wall with reveals, ledges, ribs and niches on every dressed wall. */
export function buildRammedEarth(context: EcoContext, tier: EcoTier): void {
	const { depth, solid, activity } = context.params;
	const kind = KINDS[resolveTopology(context.params)] ?? 'rect';
	for (const frame of frameWalls(context, tier)) {
		if (context.lod === 2) {
			const drop = { rect: 0.3, arch: 0.42, ovoid: 0.54 }[kind];
			const reach = 0.12 + 0.12 * depth;
			buildDistantFacade(frame, { reach, drop, pilaster: 0.12 + 0.3 * activity });
			continue;
		}
		const batter = recessOf(frame, 0.2 + 0.45 * depth * solid);
		const height = tier.height - tier.facadeY0;
		const faceAt = (y: number) =>
			TOE - batter * (1 - (1 - (y - tier.facadeY0) / height) ** BATTER_POWER);
		const reveal = recessOf(frame, 0.35 + 0.5 * depth);
		buildWall({ ...frame, kind, faceAt, reveal });
	}
}

function buildWall(frame: EarthFrame): void {
	const { context, tier, opaque, cells, borders, faceAt, kind } = frame;
	buildEnds(frame);
	for (const cell of cells) buildField(frame, cell);
	for (const { y0, height } of frame.groups) {
		if (y0 > tier.facadeY0) buildLedge(frame, y0);
		if (context.lod === 0) buildLedge(frame, y0 + height * SILL - 0.05);
	}
	// Ribs on a building corner belong to both walls, so they must not depend on the exact bays.
	const { activity, bay: width } = context.params;
	const share = triangleShare(frame, { width, height: tier.height - tier.facadeY0 });
	buildRibs(opaque, {
		tier,
		borders,
		faceAt,
		// The ribs keep clear of the widest reveal.
		free: width * (0.46 - MAX_HALF) - 0.1,
		activity,
		// Rectangular reveals leave more triangles to the ribs.
		room: share * (kind === 'rect' ? 0.6 : 0.3)
	});
}

/** Closes the wall against the base below and the crown above. */
function buildEnds({ tier, wall, opaque, faceAt }: EarthFrame): void {
	const { facadeY0, height } = tier;
	const [toe, crest] = [faceAt(facadeY0), faceAt(height)];
	const role = MaterialRole.wall;
	opaque.paint(0.5, 0.1, 0.7);
	opaque.sweep([role, null, null], [0, wall.width], () => [
		[0, facadeY0],
		[toe, facadeY0],
		[0, facadeY0 + 0.01]
	]);
	// Soffit of the deck that projects over the battered crest.
	opaque.sweep([role, null, null], [0, wall.width], () => [
		[crest, height - 0.01],
		[0, height - 0.01],
		[0, height]
	]);
}

/** Horizontal ledge that breaks the water film on the wall. */
function buildLedge({ wall, opaque, faceAt }: EarthFrame, y: number): void {
	const role = MaterialRole.trim;
	const [back, front] = [faceAt(y) - 0.04, faceAt(y - LEDGE) + LEDGE_REACH];
	opaque.paint(0.6, 0.1, 0.95);
	// The top falls outward to a drip edge.
	opaque.sweep([role, role, role, null], [0, wall.width], () => [
		[back, y - LEDGE],
		[front, y - LEDGE],
		[front, y - LEDGE * 0.4],
		[back, y]
	]);
}

/** Wall field of one bay with a glazed reveal or a planted niche. */
function buildField(frame: EarthFrame, { bay, group }: FrameCell): void {
	const { context, tier, faceAt, reveal } = frame;
	const { greenery } = context.params;
	const opening = openingOf(frame, { bay, group });
	const key = `${bay.key}/${group.index}`;
	const isNiche = rollOf(tier, 'niche', key) < greenery * 0.6;
	const share = triangleShare(frame, { width: bay.width, height: group.height });
	const rays = Math.floor((share * RAY_SHARE[context.lod]) / RAY_TRIANGLES);
	const spec: RevealSpec = {
		field: { x0: bay.x0, x1: bay.x1, y0: group.y0, y1: group.y1 },
		opening,
		faces: [faceAt(group.y0), faceAt(group.y1)],
		reveal: isNiche ? reveal * 0.8 : reveal,
		count: clamp(rays, 4, 26),
		isNiche,
		drift: rollOf(tier, 'window', key),
		floors: group.storeys.slice(1).map(({ y0 }) => y0)
	};
	if (bay.isOwned && !isNiche) context.counters.openings += group.storeys.length;
	buildReveal(frame, spec);
	if (isNiche) buildNicheBed(frame, opening);
}

/** Slender opening whose area follows the solid share of the wall. */
function openingOf(frame: EarthFrame, { bay, group }: FrameCell): Opening {
	const { context, kind } = frame;
	const { width, x } = bay;
	const mass = gradedAt(frame, context.params.solid, [x, group.y0], [0.25, 0.9]);
	const height = group.height * CLEAR;
	// Arches and ovoids lose part of their bounding box, so they get wider for the same area.
	const fill = kind === 'rect' ? 1 : 0.8;
	const half = clamp(((1 - mass) * width) / (CLEAR * fill) / 2, height * 0.2, width * MAX_HALF);
	const y0 = group.y0 + group.height * SILL;
	return { kind, x, half: Math.min(half, height * 0.56), y0, y1: y0 + height };
}

/** Planted bed at the foot of a niche. */
function buildNicheBed(frame: EarthFrame, opening: Opening): void {
	const { opaque, faceAt, reveal, context } = frame;
	const { x, y0, y1, kind } = opening;
	const foot = y0 + (kind === 'ovoid' ? 0.14 * (y1 - y0) : 0.02);
	const half = halfWidthAt(opening, foot + 0.02) * 0.92;
	const face = faceAt(foot);
	const { greenery } = context.params;
	const box = { front: face + 0.12, back: face - reveal * 0.78, y0: foot, y1: foot + 0.32 };
	const spec = { ...box, columns: [x - half, x + half], greenery };
	buildPlanterBox(opaque, spec, planterDetail(frame));
}
