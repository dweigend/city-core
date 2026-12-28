/** Timber core and steel frame of the solar gallery: cladding, decks, posts and wire railings. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { buildBackdrop, type FrameWall } from '../core/eco-frame.ts';
import { type BaySpan, clamp, rollOf, type StoreyBand } from '../core/eco-layout.ts';
import { buildPier } from '../core/eco-member.ts';

/** Depths of one gallery wall in meters. */
export interface GalleryFrame extends FrameWall {
	/** Plane of the thermal core behind the Envelope plane. */
	readonly inset: number;
	/** Outer face of the posts. */
	readonly front: number;
	/** Half width of the posts. */
	readonly post: number;
	/** Whether dense bays leave no triangles for arms, wires and split modules. */
	readonly isTight: boolean;
}

/** Steel is plain metal, never perforated sheet. */
export const STEEL = 0.1;
const DECK = 0.18;
/** Height of the deck surface above the floor level. */
export const TREAD = 0.03;
const CLADDING = 0.06;
const SILL = 0.14;
/** Head of the windows below the next floor. */
const HEAD = 0.36;
/** Heights of the wires; the last one is the handrail. */
const WIRES = [0.28, 0.54, 0.8, 1.05] as const;
/** Width of a stair well next to the front, and the landings beside it. */
export const WELL = 1.05;
export const LANDING = 0.5;
const STEP = 0.005;

/** Closes the core with timber between tall windows; no plaster stays visible. */
export function buildCore(frame: GalleryFrame): void {
	const { context, tier, wall, opaque, bays, borders, inset } = frame;
	const { width } = bays[0];
	const half = (width * (1 - clamp(1.15 * (1 - context.params.solid), 0.2, 0.86))) / 2;
	if (context.lod > 0) {
		buildCoarseCore(frame, half);
		return;
	}
	buildBackdrop(frame, inset, { sill: SILL });
	const role = MaterialRole.timber;
	opaque.paint(0.62, 0.1, 0.8);
	for (const x of borders) {
		const y = [tier.facadeY0, tier.height] as const;
		buildPier(opaque, { x, half, y, z: [-inset, CLADDING - inset], role });
	}
	opaque.paint(0.45, 0.1, 0.78);
	const bands = tier.facadeStoreys.flatMap(({ y0, y1 }) => [
		[y0, y0 + SILL],
		[y1 - HEAD, y1]
	]);
	const face = CLADDING * 0.7 - inset;
	for (const [low, high] of bands) {
		opaque.sweep([role, role, null, null], [0, wall.width], () => [
			[-inset, low],
			[face, low],
			[face, high],
			[-inset, high]
		]);
	}
}

/** One timber face with flat panes at LOD 1. */
function buildCoarseCore(frame: GalleryFrame, half: number): void {
	const { context, tier, wall, opaque, glass, bays, inset } = frame;
	buildBackdrop(frame, inset, { storeys: [] });
	const z = CLADDING - inset;
	opaque.paint(0.55, 0.1, 0.8);
	opaque.panel(MaterialRole.timber, 0, wall.width, tier.facadeY0, tier.height, z);
	for (const { index, y0, y1 } of tier.facadeStoreys.filter(({ isGlazed }) => isGlazed)) {
		for (const { key, x0, x1, isOwned } of bays) {
			glass.paint(rollOf(tier, 'window', `${key}/${index}`), 0.2, 0.75);
			glass.panel(MaterialRole.glass, x0 + half, x1 - half, y0 + SILL, y1 - HEAD, z + 0.02);
			context.counters.openings += isOwned ? 1 : 0;
		}
	}
}

/** Builds posts over the full height and one deck per storey, cut open where a stair rises. */
export function buildSteelFrame(frame: GalleryFrame, stairs: readonly BaySpan[]): void {
	const { context, tier, wall, opaque, borders, inset, front, post } = frame;
	const { timber, metal, trim } = MaterialRole;
	const wells = stairs.map(({ x0, x1 }) => [x0 + LANDING, x1 - LANDING] as const);
	const cuts = wells.flatMap(([a, b]) => [a - STEP, a, b, b + STEP]);
	const inner = cuts.filter((x) => x > 0 && x < wall.width).sort((a, b) => a - b);
	const isWell = (x: number) => wells.some(([a, b]) => x >= a && x <= b);
	for (const { y0 } of tier.facadeStoreys) {
		const isGround = y0 <= tier.facadeY0;
		const columns = isGround || context.lod > 0 ? [0, wall.width] : [0, ...inner, wall.width];
		opaque.paint(0.4, STEEL, 0.88);
		opaque.sweep([timber, metal, trim, null], columns, (x) => {
			const edge = !isGround && context.lod === 0 && isWell(x) ? front - WELL : front - 0.02;
			return [
				[-inset, y0 + TREAD - DECK],
				[edge, y0 + TREAD - DECK],
				[edge, y0 + TREAD],
				[-inset, y0 + TREAD]
			];
		});
	}
	opaque.paint(0.6, STEEL, 0.95);
	for (const x of borders) {
		const y = [tier.facadeY0 - DECK, tier.height] as const;
		buildPier(opaque, { x, half: post, y, z: [front - 2 * post, front], role: metal });
	}
}

/** Builds the railing of a storey along the whole wall: slim wires below a handrail. */
export function buildRailing({ wall, opaque, front }: GalleryFrame, { y0 }: StoreyBand): void {
	const wires = opaque.lod === 0 ? WIRES : WIRES.slice(-1);
	const z = front - 0.05;
	opaque.paint(0.3, STEEL, 0.95);
	for (const height of wires) {
		const isRail = height === WIRES[WIRES.length - 1];
		const size = isRail ? 0.05 : 0.018;
		const y = y0 + TREAD + height;
		opaque.sweep(MaterialRole.metal, [0, wall.width], () => [
			[z - size, y],
			[z + size, y],
			[z, y + size * 1.7]
		]);
	}
}
