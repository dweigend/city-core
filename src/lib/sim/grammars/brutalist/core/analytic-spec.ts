/** Headless description of the analytic hero view: eligibility, relief grid and packed uniforms. */

import type { Envelope } from '../../../envelope/envelope.ts';
import type { TierVolume } from '../../../envelope/envelope-volume.ts';
import type { Vec3 } from '../../../ports.ts';
import { foldBounds } from '../brutalist-frame.ts';
import type { BrutalistParams } from '../brutalist-params.ts';
import { extractBrutalist } from '../brutalist-schema.ts';
import { planTiers } from '../brutalist-tier.ts';

/** Uniform inputs of one analytic building. */
export interface AnalyticSpec {
	/** Center of the box hull in world meters. */
	readonly center: Vec3;
	/** Width, height and depth of the hull in meters. */
	readonly size: Vec3;
	/** `ANALYTIC_VECTORS` packed vec4 values; see `packSpec()` for the layout. */
	readonly payload: Float32Array;
}

/** Either the inputs of the analytic view or the reason why the building keeps its mesh. */
export type AnalyticVerdict = { readonly spec: AnalyticSpec } | { readonly reason: string };

/** Vectors in `AnalyticSpec.payload`: three per face kind, then three shared ones. */
export const ANALYTIC_VECTORS = 12;

/** Plane contact tolerance in meters. */
const CONTACT = 1e-4;
/** Concrete beside a corner beyond the relief depth, so that recesses of two walls never meet. */
const CORNER_COVER = 0.45;
/** Smallest chart in meters that still carries a bay. */
const MIN_CHART = 2.4;
/** Half height of the solid course between two orders, in meters. */
const COURSE = 0.5;
/** Rounding, slab and roof dimensions in meters; `splay` is the inward taper of a reveal. */
const DETAIL = { corner: 0.14, splay: 0.12, slab: 0.17, coping: 0.42, parapet: 0.9 } as const;

/** One face kind: opening grid centered on the chart, and the bounds of the chart around it. */
interface FaceGrid {
	readonly cell: readonly [number, number];
	readonly count: readonly [number, number];
	/** Half extents of an opening at the wall plane. */
	readonly half: readonly [number, number];
	readonly depth: number;
	/** Distances from the grid center to the chart sides, its top and its bottom. */
	readonly bounds: readonly [number, number, number];
	/** Spacing of the slab bands. */
	readonly floor: number;
}

/** Checks a building and derives its analytic inputs. Unsupported ones return a reason. */
export function analyticSpec(envelope: Envelope): AnalyticVerdict {
	const { tiers } = envelope.volume;
	if (envelope.facade !== 'brutalist') return { reason: 'needs the Brutalist facade' };
	if (tiers.length !== 1) return { reason: 'needs a single tier' };
	const [tier] = tiers;
	if (tier.profile || tier.openTop || !isAxisBox(tier)) return { reason: 'needs an upright box' };
	if (tier.edgeRoles?.includes('party')) return { reason: 'has a party wall' };
	return describe(envelope, tier);
}

function describe(envelope: Envelope, { ring, bottomY, topY }: TierVolume): AnalyticVerdict {
	const design = extractBrutalist(envelope.params);
	const [west, east] = span(ring.map(([x]) => x));
	const [north, south] = span(ring.map(([, z]) => z));
	const [width, length] = [east - west, south - north];
	const depth = Math.min(design.depth, Math.min(width, length) * 0.12);
	if (Math.min(width, length) - 2 * (depth + CORNER_COVER) < MIN_CHART)
		return { reason: 'is too narrow for its relief' };
	const rows = orderRows(envelope, design);
	if (!rows) return { reason: 'is too low for a storey between base and crown' };
	const wall = (chart: number) => wallGrid(chart, rows, { ...design, depth });
	const kinds = [wall(length), roofGrid(width, length, design.crown), wall(width)];
	const center = [(west + east) / 2, bottomY + rows.center, (north + south) / 2] as const;
	const payload = packSpec(kinds, [...center, envelope.seed % 4096], { ...design, depth });
	const hull: Vec3 = [center[0], (bottomY + topY) / 2, center[2]];
	return { spec: { center: hull, size: [width, topY - bottomY, length], payload } };
}

interface OrderRows {
	/** Height of the grid center above the foundation, and of the building top above that center. */
	readonly center: number;
	readonly top: number;
	readonly count: number;
	readonly height: number;
	readonly floor: number;
}

/** Stacks whole orders on the storey grid between the base and the crown. */
function orderRows(envelope: Envelope, design: BrutalistParams): OrderRows | null {
	const [plan] = planTiers(envelope, design, 0);
	const { height, head, base, floor } = foldBounds(plan.tier, plan.design);
	const ground = base - floor >= -CONTACT ? base - floor : base;
	const start = design.base === 'battered' ? base : ground;
	const storeys = Math.floor((head - start) / floor + CONTACT);
	if (storeys < 1) return null;
	const order = Math.min(design.order, storeys);
	const count = Math.floor(storeys / order);
	const center = start + (count * order * floor) / 2;
	return { center, top: height - center, count, height: order * floor, floor };
}

function wallGrid(
	chart: number,
	{ count, height, top, center, floor }: OrderRows,
	{ bay, solid, depth }: BrutalistParams
): FaceGrid {
	const usable = chart - 2 * (depth + CORNER_COVER);
	const bays = Math.max(1, Math.round(usable / bay));
	const pitch = usable / bays;
	const tall = 1 - (2 * COURSE) / height;
	const wide = Math.min(0.86, Math.max(0.4, ((1 - solid) / tall) * 1.6));
	return {
		cell: [pitch, height],
		count: [bays, count],
		half: [(pitch * wide) / 2, (height * tall) / 2],
		depth,
		// The rounding stops far below the ground, so that walls meet it at full width.
		bounds: [chart / 2, top, center + 100],
		floor
	};
}

/** The deck behind the coping is a single wide opening without slab bands. */
function roofGrid(width: number, length: number, crown: number): FaceGrid {
	return {
		cell: [width, length],
		count: [1, 1],
		half: [width / 2 - DETAIL.coping, length / 2 - DETAIL.coping],
		depth: Math.min(DETAIL.parapet, crown * 0.4),
		bounds: [width / 2, length / 2, length / 2],
		floor: 1e4
	};
}

/**
 * Packs vec4 values: per kind (east-west walls, roof, north-south walls) `cell, count`,
 * `half, depth, floor` and `bounds, 0`; then `grid center, seed`, `corner, fillet, opening radius,
 * splay` and `slab half height, slab setback, gradient, pane fillet`.
 */
function packSpec(
	kinds: readonly FaceGrid[],
	origin: readonly number[],
	{ depth, gradient }: BrutalistParams
): Float32Array {
	const fillet = Math.min(0.4, Math.max(0.1, depth * 0.24));
	const faces = kinds.flatMap(({ cell, count, half, bounds, ...face }) => [
		...[...cell, ...count],
		...[...half, face.depth, face.floor],
		...[...bounds, 0]
	]);
	const rounding = [DETAIL.corner, fillet, fillet * 1.6, DETAIL.splay];
	return Float32Array.of(
		...faces,
		...origin,
		...rounding,
		...[DETAIL.slab, depth * 0.5, gradient, fillet * 0.3]
	);
}

function isAxisBox({ ring }: TierVolume): boolean {
	if (ring.length !== 4) return false;
	return ring.every(([x, z], i) => {
		const [nextX, nextZ] = ring[(i + 1) % 4];
		return Math.abs(nextX - x) < CONTACT !== Math.abs(nextZ - z) < CONTACT;
	});
}

function span(values: readonly number[]): readonly [number, number] {
	return [Math.min(...values), Math.max(...values)];
}
