/**
 * Undulating planter terraces (G07): only the slab edges swing, the columns stay strictly straight.
 * Every slab ends in a planter trough, and tree loggias rise through slabs that pull back.
 */

import { buildDistantFacade } from '../core/eco-distant.ts';
import { perimeterWave } from '../core/eco-field.ts';
import {
	buildBackdrop,
	type FrameWall,
	frameWalls,
	gradedAt,
	recessOf,
	triangleShare
} from '../core/eco-frame.ts';
import type { EcoContext, EcoTier } from '../core/eco-layout.ts';
import { clamp, type StoreyBand } from '../core/eco-layout.ts';
import { buildMember } from '../core/eco-member.ts';
import { resolveTopology } from '../eco-params.ts';
import { buildLoggiaTree, isLoggia, loggiaShare } from './wave-terrace-loggia.ts';
import { buildTerrace } from './wave-terrace-slab.ts';

/** Contour of the slab edges of one wall. */
interface TerraceFrame extends FrameWall {
	readonly inset: number;
	/** Radius of the straight columns. */
	readonly column: number;
	/** Largest cantilever in front of the columns, in meters. */
	readonly reach: number;
	/** Phase shift per storey in full waves. */
	readonly drift: number;
	/** Length of a wave in meters. */
	readonly wave: number;
}

/** Depth of the column axes. */
const AXIS = -0.3;
/** Smallest cantilever of a slab, as a share of the largest. */
const MIN_REACH = 0.12;
/** Waves per storey of in-phase and of diagonally drifting terraces. */
const DRIFTS = { vertical: 0.06, diamond: 0.36 } as const;
/** Triangles of one slab segment at LOD 0 and 1. */
const SEGMENT_TRIANGLES = [32, 12, 0] as const;
/** Share of all triangles that the slabs may use. */
const SLAB_SHARE = 0.72;
/** Length of the slab segments in meters. */
const SEGMENT_RANGE = [0.7, 3] as const;

/** Builds columns, undulating slabs with troughs, and tree loggias on every dressed wall. */
export function buildWaveTerrace(context: EcoContext, tier: EcoTier): void {
	const { depth, solid, bay } = context.params;
	const isDrifting = resolveTopology(context.params) === 'diamond';
	for (const frame of frameWalls(context, tier)) {
		const terrace: TerraceFrame = {
			...frame,
			inset: recessOf(frame, 0.75 + 0.25 * depth),
			column: (0.11 + 0.16 * solid) * clamp(bay / 6, 0.8, 1.3),
			reach: Math.min(0.25 + 0.85 * depth, tier.outReach),
			drift: isDrifting ? DRIFTS.diamond : DRIFTS.vertical,
			wave: bay * 2.1
		};
		if (context.lod === 2) buildDistant(terrace);
		else buildWall(terrace);
	}
}

function buildWall(frame: TerraceFrame): void {
	const { context, tier, opaque, inset, column, borders, cells } = frame;
	buildBackdrop(frame, inset, { sill: 0.12 });
	opaque.paint(0.6, 0.1, 0.9);
	for (const x of borders) {
		const sides = context.lod === 0 ? 8 : 4;
		buildMember(opaque, {
			path: [
				[x, tier.facadeY0, AXIS],
				[x, tier.height, AXIS]
			],
			radius: column,
			sides
		});
	}
	for (const storey of tier.facadeStoreys) buildLevel(frame, storey);
	for (const cell of cells) {
		if (isLoggia(frame, cell)) buildLoggiaTree(frame, cell, { inset, axis: AXIS });
	}
}

/** One slab with its trough along the whole wall; it carries the floor of `storey`. */
function buildLevel(frame: TerraceFrame, storey: StoreyBand): void {
	const { context, tier, wall, opaque, inset, column, reach } = frame;
	const { greenery, solid } = context.params;
	const share = triangleShare(frame, { width: 1, height: storey.height }) * SLAB_SHARE;
	const step = clamp(SEGMENT_TRIANGLES[context.lod] / share, ...SEGMENT_RANGE);
	const count = Math.max(2, Math.ceil(wall.width / step));
	const edges = Array.from({ length: count + 1 }, (_, i) => (i / count) * wall.width);
	buildTerrace(opaque, {
		columns: edges,
		back: -inset,
		floor: storey.y0,
		reach,
		edgeAt: (x) => edgeAt(frame, storey, x),
		// Loggias keep a slim ledge that ends behind the columns.
		ledge: AXIS - column - 0.05,
		trough: 0.32 + 0.5 * solid,
		greenery,
		isGrounded: storey.y0 <= tier.facadeY0
	});
}

/** Front edge of a slab: the wave in front of the columns, pulled back where a loggia rises. */
function edgeAt(frame: TerraceFrame, storey: StoreyBand, x: number): number {
	const { context, tier, wall, reach, column, drift, wave } = frame;
	const { activity } = context.params;
	const swing = 0.5 + 0.45 * activity;
	const crest = perimeterWave(tier, wall, x, wave, storey.index * drift);
	const cantilever = reach * Math.max(MIN_REACH, 1 - swing + swing * crest);
	const graded = gradedAt(frame, cantilever, [x, storey.y0], [reach * 0.15, reach]);
	const ledge = AXIS - column - 0.05;
	return graded + (ledge - graded) * loggiaShare(frame, storey, x);
}

/** Straight wedges whose depth follows the wave at the few available positions. */
function buildDistant(frame: TerraceFrame): void {
	const { drift, reach } = frame;
	const [storey] = frame.tier.facadeStoreys;
	buildDistantFacade(frame, {
		reach: (x) => Math.max(0.15, edgeAt(frame, storey, x)),
		drop: 0.35 + reach * 0.12 + drift * 0.5,
		pilaster: 0.2
	});
}
