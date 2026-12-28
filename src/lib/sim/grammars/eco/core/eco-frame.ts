/** Bays, storey groups, fields and triangle shares of a dressed wall, shared by the structure systems. */

import { applyGradient, evalEcoField } from './eco-field.ts';
import {
	type BaySpan,
	bayBorders,
	divideBays,
	type EcoContext,
	type EcoTier,
	type EcoWall,
	groupStoreys,
	type StoreyGroup
} from './eco-layout.ts';
import type { PlanterDetail } from './eco-member.ts';
import { buildThermalWall, type ThermalZone } from './eco-shell.ts';
import { type OrganicSurface, wallSurfaces } from './eco-surface.ts';

/** Module of one bay and one storey group. */
export interface FrameCell {
	readonly bay: BaySpan;
	readonly group: StoreyGroup;
}

/** One dressed wall with the grid that carries its structure. */
export interface FrameWall {
	readonly context: EcoContext;
	readonly tier: EcoTier;
	readonly wall: EcoWall;
	readonly opaque: OrganicSurface;
	readonly glass: OrganicSurface;
	/** Bays of this wall. On a drum the adjoining bays are included, so that members which cross a
	 * facet joint are built on both sides of it. */
	readonly bays: readonly BaySpan[];
	/** Structural axes; adjacent walls share the ones at their joints. */
	readonly borders: readonly number[];
	/** Storeys in modules of `params.order`. */
	readonly groups: readonly StoreyGroup[];
	/** Every bay of every group. */
	readonly cells: readonly FrameCell[];
}

/** Triangles that a system may spend on a whole building at LOD 0 and 1. */
const TRIANGLE_CAPS = [21000, 5200, 480] as const;
/** Smallest share of a storey bay that pays for a modeled window at LOD 1. */
const MIN_WINDOW_SHARE = 34;
/** Smallest shares of a storey bay that pay for molded and for boxed planters at LOD 0. */
const MIN_MOLDED_SHARE = 160;
const MIN_BOXED_SHARE = 105;

/** Prepares every dressed wall of a tier. */
export function frameWalls(context: EcoContext, tier: EcoTier): FrameWall[] {
	const groups = groupStoreys(tier.facadeStoreys, context.params.order);
	return tier.dressed.map((wall) => {
		const own = divideBays(wall, context.params.bay);
		const bays = withNeighbors(wall, own, context);
		const cells = groups.flatMap((group) => bays.map((bay) => ({ bay, group })));
		const borders = bayBorders(own);
		return { context, tier, wall, ...wallSurfaces(context, wall), bays, borders, groups, cells };
	});
}

/**
 * Prepares every dressed wall of a tier with corner zones that end on a bay border. The mitre then
 * cuts fewer faces, while adjoining walls still meet on the same bisector.
 */
export function alignedFrames(context: EcoContext, tier: EcoTier): FrameWall[] {
	return frameWalls(context, tier).map((frame) => {
		const { wall, bays } = frame;
		if (wall.facets > 1) return frame;
		const aligned = { ...wall, mitreZone: Math.min(bays[0].width, wall.width / 2) };
		return { ...frame, wall: aligned, ...wallSurfaces(context, aligned) };
	});
}

/**
 * Fair share of the triangle budget for a module of the given size in meters. Larger buildings get
 * coarser members instead of more triangles.
 */
export function triangleShare(
	{ context, tier }: FrameWall,
	{ width, height }: { readonly width: number; readonly height: number }
): number {
	const facade = tier.perimeter * (tier.site.topY - tier.site.bottomY);
	return (TRIANGLE_CAPS[context.lod] * width * height) / facade;
}

/**
 * Scales `value` by `params.field` and `params.gradient`. Positions beyond a drum facet are read
 * on the neighboring facet, so every facet sees the same value for a shared bay.
 */
export function gradedAt(
	{ context: { params }, tier, wall }: Pick<FrameWall, 'context' | 'tier' | 'wall'>,
	value: number,
	[x, y]: readonly [x: number, y: number],
	range?: readonly [min: number, max: number]
): number {
	const { facets, width, edgeIndex } = wall;
	const step = facets > 1 ? Math.floor(x / width + 1e-6) : 0;
	const host = step === 0 ? wall : tier.walls[(edgeIndex + step + facets) % facets];
	const field = evalEcoField(params.field, tier, host, x - step * width, y);
	return applyGradient(value, params.gradient, field, range);
}

/**
 * Closes the full system zone of a wall `inset` meters behind the Envelope plane. Windows have no
 * mullions, which would vanish behind the structure. At LOD 1 procedural cells replace the windows
 * behind screens (`isScreened`) and in storey bays that are too small for modeled ones.
 */
export function buildBackdrop(
	frame: FrameWall,
	inset: number,
	zone: Partial<ThermalZone> = {},
	isScreened = false
): void {
	const { context, tier, wall } = frame;
	const { facadeY0, height, facadeStoreys } = tier;
	const full = { y0: facadeY0, y1: height, inset, storeys: facadeStoreys };
	const isModeled = context.lod === 0 || (!isScreened && storeyShare(frame) > MIN_WINDOW_SHARE);
	const lod = isModeled && context.lod < 2 ? 1 : 2;
	buildThermalWall({ ...context, lod }, tier, wall, { ...full, ...zone });
}

function storeyShare(frame: FrameWall): number {
	const [{ height }] = frame.tier.facadeStoreys;
	return triangleShare(frame, { width: frame.bays[0].width, height });
}

/** Planter detail that a storey bay can afford. */
export function planterDetail(frame: FrameWall): PlanterDetail {
	const share = storeyShare(frame);
	if (frame.context.lod > 0 || share < MIN_BOXED_SHARE) return 'bed';
	return share < MIN_MOLDED_SHARE ? 'box' : 'trough';
}

/** Safe depth of a recess behind the Envelope plane in meters. */
export function recessOf({ tier }: FrameWall, depth: number): number {
	return Math.min(depth, 3, tier.inReach * 0.45);
}

/** Adds the bays of both adjoining facets of a drum, each bay once. */
function withNeighbors(
	wall: EcoWall,
	bays: readonly BaySpan[],
	{ params }: EcoContext
): readonly BaySpan[] {
	const { facets, width, edgeIndex } = wall;
	if (facets === 1) return bays;
	const known = new Map(bays.map((bay) => [bay.key, bay]));
	for (const step of [-1, 1]) {
		const host = { ...wall, edgeIndex: (edgeIndex + step + facets) % facets };
		const fresh = divideBays(host, params.bay).filter(({ key }) => !known.has(key));
		for (const bay of fresh) known.set(bay.key, shifted(bay, step * width));
	}
	return [...known.values()];
}

function shifted(bay: BaySpan, offset: number): BaySpan {
	const { x0, x1, x } = bay;
	return { ...bay, x0: x0 + offset, x1: x1 + offset, x: x + offset, isOwned: false };
}
