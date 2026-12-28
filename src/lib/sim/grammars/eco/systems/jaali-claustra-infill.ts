/** Screens between the piers: hit-and-miss bond, turned blocks or a lattice around an oculus. */

import type { Point2 } from '../core/eco-curve.ts';
import { type FrameWall, gradedAt } from '../core/eco-frame.ts';
import { type BaySpan, clamp } from '../core/eco-layout.ts';
import type { WallField } from '../core/eco-opening.ts';
import type { EcoTopology } from '../eco-params.ts';
import { type BlockField, buildBlocks } from './jaali-claustra-blocks.ts';
import { buildDisc, buildOculus, oculusTriangles, planOculus } from './jaali-claustra-oculus.ts';
import {
	buildBond,
	buildClaustra,
	buildFlatScreen,
	type ScreenField
} from './jaali-claustra-screen.ts';

/** Depths and masonry sizes of one wall in meters. */
export interface MasonryFrame extends FrameWall {
	readonly topology: EcoTopology;
	readonly inset: number;
	/** Half width of the piers. */
	readonly pier: number;
	/** Thickness of the screens. */
	readonly leaf: number;
}

/** Outer face of the screens. */
export const FACE = -0.08;
/** Bounds of the open share of a screen. */
const POROSITY = [0.08, 0.6] as const;
/** Turn of a fully open block, and the open share that it leaves. */
const MAX_TURN = Math.PI / 3;
const TURNED_POROSITY = 0.5;
/** Direction of the sweep across a bay; the rest of it climbs with the height. */
const SWEEP = 0.78;
/** Triangles that procedural cells behind turned blocks save per storey bay. */
const SAVED = 22;
/** Sides of an oculus at LOD 1. */
const DISTANT_SIDES = 10;

/** Builds the porous screen of a bay within `room` triangles. */
export function buildScreen(
	frame: MasonryFrame,
	field: WallField,
	bay: BaySpan,
	room: number
): void {
	const { context, opaque, topology, leaf, inset } = frame;
	const isTurned = topology === 'diamond';
	const turn = sweepOf(frame, field, bay);
	const porosity = isTurned ? turnedPorosity(field, turn) : evenPorosity(frame);
	const screen: ScreenField = { ...field, z0: FACE - leaf, z1: FACE, room, porosity };
	if (context.lod > 0) {
		const oculus =
			topology === 'ovoid' ? { ...planOculus(field, 0), sides: DISTANT_SIDES } : undefined;
		const spare = oculus ? room - oculus.sides * 2 : room;
		buildFlatScreen(opaque, { ...screen, room: spare }, !oculus);
		if (oculus) buildDisc(opaque, oculus, FACE + 0.03);
	} else if (isTurned) {
		const depths = { z0: 0.04 - inset, z1: FACE + 0.14 };
		buildBlocks(opaque, { ...field, ...depths, turn, room: room + SAVED });
	} else if (topology === 'ovoid') buildEyedLattice(frame, screen);
	else buildBond(opaque, screen);
}

/** Lattice around a round terracotta oculus. */
function buildEyedLattice({ opaque, inset }: MasonryFrame, screen: ScreenField): void {
	const oculus = planOculus(screen, screen.room);
	const room = screen.room - oculusTriangles(oculus);
	buildClaustra(opaque, { ...screen, room, oculus });
	buildOculus(opaque, oculus, { back: screen.z0, front: FACE + 0.12, wall: 0.02 - inset });
}

function evenPorosity(frame: MasonryFrame): ScreenField['porosity'] {
	const { activity, solid } = frame.context.params;
	const open = 0.1 + 0.62 * activity * (1.3 - solid);
	return (point) => gradedAt(frame, open, point, POROSITY);
}

/**
 * Turn of the blocks, a smooth diagonal sweep from 0° to 60° across the bay. Every other bay
 * mirrors it, so the sweep swings back and forth along the wall. `activity` shifts its middle
 * toward the open end, field and gradient stretch it over the building.
 */
function sweepOf(frame: MasonryFrame, { x0, x1, y0, y1 }: WallField, bay: BaySpan) {
	const isMirrored = bay.index % 2 !== 0;
	const ease = 1.7 - 1.2 * frame.context.params.activity;
	const turn: BlockField['turn'] = (u, v) => {
		const along = SWEEP * (isMirrored ? 1 - u : u) + (1 - SWEEP) * v;
		const point = [x0 + u * (x1 - x0), y0 + v * (y1 - y0)] as const;
		const t = clamp(gradedAt(frame, along ** ease, point), 0, 1);
		return (isMirrored ? -1 : 1) * MAX_TURN * t * t * (3 - 2 * t);
	};
	return turn;
}

function turnedPorosity(
	{ x0, x1, y0, y1 }: WallField,
	turn: BlockField['turn']
): ScreenField['porosity'] {
	return ([x, y]: Point2) => {
		const angle = Math.abs(turn((x - x0) / (x1 - x0), (y - y0) / (y1 - y0)));
		return Math.max(0.01, (TURNED_POROSITY * angle) / MAX_TURN);
	};
}
