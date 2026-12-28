/**
 * Hyperboloid gridshells (G02): two families of straight, counter-rotating struts between twisted
 * rings. Every bay carries one stack of shells in front of a recessed glazed wall.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildDistantFacade } from '../core/eco-distant.ts';
import {
	buildBackdrop,
	type FrameWall,
	frameWalls,
	gradedAt,
	recessOf,
	triangleShare
} from '../core/eco-frame.ts';
import type { BaySpan, EcoContext, EcoTier, StoreyGroup } from '../core/eco-layout.ts';
import { clamp } from '../core/eco-layout.ts';
import { buildDeck, buildMember } from '../core/eco-member.ts';
import { buildIntegralTrough } from '../core/eco-organs.ts';
import { resolveTopology } from '../eco-params.ts';
import { buildClimbers, buildGridshell, type Gridshell } from './hyperboloid-shell.ts';

/** Depths of one wall in meters. */
interface ShellFrame extends FrameWall {
	readonly isSteep: boolean;
	/** Half depth and axis depth of the shells. */
	readonly halfDepth: number;
	readonly axis: number;
	readonly inset: number;
	/** Front edge of the ring decks. */
	readonly deckFront: number;
}

/** Height of the compression decks between two stacks. */
const DECK = 0.24;
/** Half width of the frame posts. */
const POST = 0.09;
/** Scale of the narrow ring of a chalice. */
const CHALICE = 0.76;
/** Triangles per storey bay for windows, decks and posts at LOD 0 and 1. */
const RESERVE = [26, 20, 0] as const;

/** Builds stacked gridshells with decks, frame posts and climbing plants on every dressed wall. */
export function buildHyperboloid(context: EcoContext, tier: EcoTier): void {
	const { depth } = context.params;
	const isSteep = resolveTopology(context.params) === 'cross';
	for (const frame of frameWalls(context, tier)) {
		const halfDepth = Math.min(0.35 + 0.36 * depth, recessOf(frame, 3) * 0.6);
		const axis = -0.45 * halfDepth;
		const inset = halfDepth - axis + 0.12;
		const shells = { ...frame, isSteep, halfDepth, axis, inset, deckFront: axis + halfDepth + 0.1 };
		if (context.lod === 2) {
			const relief = { reach: shells.deckFront + 0.1, drop: isSteep ? 0.7 : 0.45, pilaster: 0.3 };
			buildDistantFacade(frame, relief);
		} else buildWall(shells);
	}
}

function buildWall(frame: ShellFrame): void {
	const { context, tier, opaque, inset, axis, deckFront, borders, groups, cells } = frame;
	buildBackdrop(frame, inset, { solid: Math.min(context.params.solid, 0.4), sill: 0.3 });
	buildFoot(frame);
	for (const { y1 } of groups) {
		const role = MaterialRole.timber;
		buildDeck(opaque, { y0: y1 - DECK, y1, back: -inset, front: deckFront, role });
	}
	opaque.paint(0.6, 0.1, 0.8);
	for (const x of borders) {
		const [y0, y1] = [tier.facadeY0, tier.height];
		buildMember(opaque, {
			path: [
				[x, y0, axis],
				[x, y1, axis]
			],
			radius: POST * Math.SQRT2,
			sides: 4
		});
	}
	for (const { bay, group } of cells) buildStack(frame, bay, group);
}

/** Foot deck with a continuous planter from which the climbers rise. */
function buildFoot({ context, tier, wall, opaque, inset, deckFront }: ShellFrame): void {
	const { greenery } = context.params;
	const [y0, y1] = [tier.facadeY0, tier.facadeY0 + 0.14];
	const front = deckFront + 0.55 * Math.min(1, greenery * 2);
	buildDeck(opaque, { y0, y1, back: -inset, front, role: MaterialRole.timber });
	if (greenery < 0.05 || context.lod > 0) return;
	buildIntegralTrough(opaque, {
		columns: [0, wall.width],
		front: front - 0.03,
		back: deckFront - 0.02,
		y0: y1 - 0.01,
		y1: y1 + 0.3 + 0.25 * greenery,
		greenery
	});
}

/** One shell of a stack; the lowest one carries the climbing plants. */
function buildStack(frame: ShellFrame, bay: BaySpan, group: StoreyGroup): void {
	const { context, opaque, isSteep, halfDepth, axis } = frame;
	const { solid, activity, greenery } = context.params;
	const isLowest = group.index === 0;
	const twist = gradedAt(frame, (isSteep ? 106 : 82) + 26 * activity, [bay.x, group.y0], [60, 140]);
	const reserve = RESERVE[context.lod] * group.storeys.length;
	const shell: Gridshell = {
		x: bay.x,
		y0: group.y0 + (isLowest ? 0.12 : -0.02),
		y1: group.y1 - DECK + 0.02,
		z: axis,
		halfWidth: bay.width / 2 - POST - 0.06,
		halfDepth,
		twist: (twist * Math.PI) / 180,
		// Chalices open in turns toward the deck above and below.
		lower: isSteep && group.index % 2 === 0 ? CHALICE : 1,
		upper: isSteep && group.index % 2 === 1 ? CHALICE : 1,
		strut: (0.035 + 0.075 * solid) * clamp(bay.width / 5, 0.75, 1.5)
	};
	const room = triangleShare(frame, { width: bay.width, height: group.height }) - reserve;
	buildGridshell(opaque, shell, room);
	if (isLowest && context.lod === 0) buildClimbers(opaque, shell, greenery);
}
