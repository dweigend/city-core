/**
 * Reciprocal tree columns (G03): straight poles run from the foot to their branch tip and part at
 * every fork, while a central shaft carries straight through to the header.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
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
	type StoreyBand,
	type StoreyGroup
} from '../core/eco-layout.ts';
import { buildDeck, buildMember, buildPlanterBox } from '../core/eco-member.ts';
import type { WallBox } from '../core/eco-surface.ts';
import { resolveTopology } from '../eco-params.ts';
import { buildTree, type TreeSpec } from './tree-column-branches.ts';

/** Depths and member sizes of one wall in meters. */
interface GroveFrame extends FrameWall {
	/** Branches of neighboring trees cross instead of meeting at the bay border. */
	readonly isCrossing: boolean;
	readonly inset: number;
	/** Circumradius of one pole. */
	readonly pole: number;
}

/** Height of the header beams. */
const HEADER = 0.3;
/** Gap between the topmost header and the roof plane, which would flicker if they were coplanar. */
const TOP_CLEARANCE = 0.01;
/** Depth of the tree axes. */
const AXIS = -0.2;
const INFILL_DEPTH = 0.09;
/** Triangles per storey bay for windows, decks, infill and planters at LOD 0 and 1. */
const RESERVE = [38, 20, 0] as const;

/** Builds trees, headers, infill panels and planted balustrades on every dressed wall. */
export function buildTreeColumn(context: EcoContext, tier: EcoTier): void {
	const { depth, solid, bay } = context.params;
	const isCrossing = resolveTopology(context.params) === 'cross';
	for (const frame of frameWalls(context, tier)) {
		const pole = (0.055 + 0.075 * solid) * clamp(bay / 5, 0.8, 1.4);
		if (context.lod === 2) {
			const reach = 0.2 + 0.25 * depth;
			buildDistantFacade(frame, { reach, drop: isCrossing ? 1.1 : 0.75, pilaster: 0.2 });
		} else buildWall({ ...frame, isCrossing, pole, inset: recessOf(frame, 0.55 + depth * 0.7) });
	}
}

function buildWall(frame: GroveFrame): void {
	const { context, tier, opaque, inset, pole, bays, borders, groups, cells } = frame;
	buildBackdrop(frame, inset);
	const role = MaterialRole.timber;
	for (const { y1 } of tier.facadeStoreys) {
		const isHeader = groups.some((group) => group.y1 === y1);
		const front = isHeader ? AXIS + pole * 3 + 0.12 : AXIS - pole * 2.6;
		const top = y1 === tier.height ? y1 - TOP_CLEARANCE : y1;
		const y0 = y1 - (isHeader ? HEADER : 0.2);
		buildDeck(opaque, { y0, y1: top, back: -inset, front, role });
	}
	opaque.paint(0.55, 0.1, 0.85);
	for (const x of borders) buildUpright(frame, x, 0.09, AXIS - pole * 3);
	for (const { x } of context.lod > 0 ? bays : []) buildUpright(frame, x, pole * 2.2, AXIS);
	for (const { bay, group } of cells) {
		buildTree(opaque, treeOf(frame, bay, group));
		for (const storey of group.storeys) buildInfill(frame, bay, storey);
	}
}

/** Straight post over the system zone; it ends inside the topmost header, below the roof plane. */
function buildUpright({ tier, opaque }: GroveFrame, x: number, radius: number, z: number): void {
	const path: Point[] = [
		[x, tier.facadeY0, z],
		[x, tier.height - HEADER / 2, z]
	];
	buildMember(opaque, { path, radius, sides: opaque.lod === 0 ? 4 : 3 });
}

/** Fork height, tips and level of detail of one tree. */
function treeOf(frame: GroveFrame, bay: BaySpan, group: StoreyGroup): TreeSpec {
	const { context, wall, isCrossing, pole } = frame;
	const { width, x } = bay;
	const area = { width, height: group.height };
	const room = triangleShare(frame, area) - RESERVE[context.lod] * group.storeys.length;
	const split = gradedAt(frame, 0.66 - 0.42 * context.params.activity, [x, group.y0], [0.24, 0.78]);
	// Tips at a building corner stay on their own wall; on a drum the next facet continues them.
	const margin = wall.facets === 1 ? pole * 1.2 : -Infinity;
	return {
		x,
		z: AXIS,
		y0: group.y0,
		y1: group.y1 - HEADER + 0.03,
		split,
		reach: (width / 2) * (isCrossing ? 1.36 : 1),
		limits: [margin, wall.width - margin],
		pole,
		room,
		isDense: isCrossing
	};
}

/** Infill panel over half a storey bay, and a planted balustrade; both are drawn by lot. */
function buildInfill(frame: GroveFrame, bay: BaySpan, { index, y0, y1 }: StoreyBand): void {
	const { context, tier, opaque, inset, pole } = frame;
	const { solid, greenery } = context.params;
	const key = `${bay.key}/${index}`;
	const roll = rollOf(tier, 'infill', key);
	if (roll < gradedAt(frame, solid * 0.75, [bay.x, y0])) {
		const start = rollOf(tier, 'side', key) < 0.5 ? bay.x0 : bay.x;
		const half = bay.width / 2;
		buildPanel(frame, { x0: start + 0.12, x1: start + half - 0.12, y0, y1: y1 - 0.2 }, key);
	}
	if (rollOf(tier, 'balustrade', key) >= greenery * 0.85) return;
	const front = AXIS - pole * 2.8;
	const trough = { front, back: Math.max(-inset + INFILL_DEPTH, front - 0.45), y0, greenery };
	const columns = [bay.x0 + 0.1, bay.x1 - 0.1];
	const spec = { ...trough, columns, y1: y0 + 0.4 + 0.15 * greenery };
	buildPlanterBox(opaque, spec, planterDetail(frame));
}

/** Timber or clay panel on the thermal wall. */
function buildPanel(
	{ tier, opaque, inset }: GroveFrame,
	{ x0, x1, y0, y1 }: Pick<WallBox, 'x0' | 'x1' | 'y0' | 'y1'>,
	key: string
): void {
	const isClay = rollOf(tier, 'clay', key) < 0.4;
	const role = isClay ? MaterialRole.accent : MaterialRole.timber;
	opaque.paint(rollOf(tier, 'tint', key), isClay ? 0.5 : 0.2, 0.8);
	opaque.wallBox(role, { x0, x1, y0, y1, z0: -inset, z1: -inset + INFILL_DEPTH });
}
