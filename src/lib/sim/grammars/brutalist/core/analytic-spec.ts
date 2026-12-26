/** Headless description of the analytic hero view: eligibility, relief grid and packed uniforms. */

import type { Envelope } from '../../../envelope/envelope.ts';
import type { TierVolume } from '../../../envelope/envelope-volume.ts';
import type { Vec3 } from '../../../ports.ts';
import type { BrutalistParams } from '../brutalist-params.ts';
import { extractBrutalist } from '../brutalist-schema.ts';
import {
	chartWidth,
	type OrderRows,
	packSpec,
	roofGrid,
	spongeGrid,
	wallGrid
} from './analytic-grid.ts';
import { foldBounds } from './brutalist-frame.ts';
import { planTiers } from './brutalist-tier.ts';

/** Relief of the analytic view: rounded openings, a sponge of three levels, or a turned tower. */
export type AnalyticField = 'fillet' | 'menger' | 'twist';

/** Accepted relief names, in menu order. */
export const ANALYTIC_FIELDS: readonly AnalyticField[] = ['fillet', 'menger', 'twist'];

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

/** Vectors in `AnalyticSpec.payload`: three per face kind, then four shared ones. */
export const ANALYTIC_VECTORS = 13;

/** Plane contact tolerance in meters. */
const CONTACT = 1e-4;
/** Smallest chart in meters that still carries a bay. */
const MIN_CHART = 2.4;
/** Rounding and slab dimensions in meters; `splay` is the inward taper of a reveal. */
const DETAIL = { corner: 0.14, splay: 0.12, slab: 0.17 } as const;
/** Largest turn of a twisted section against the lot in radians, reached at the ground and the top. */
const TURN = Math.PI / 12;
/** Share of the largest inscribed footprint that a twisted section keeps clear of the hull. */
const CLEARANCE = 0.985;
/** Checks a building and derives the inputs of `field`. Unsupported ones return a reason. */
export function analyticSpec(envelope: Envelope, field: AnalyticField = 'fillet'): AnalyticVerdict {
	const { tiers } = envelope.volume;
	if (envelope.facade !== 'brutalist') return { reason: 'needs the Brutalist facade' };
	if (tiers.length !== 1) return { reason: 'needs a single tier' };
	const [tier] = tiers;
	if (tier.profile || tier.openTop || !isAxisBox(tier)) return { reason: 'needs an upright box' };
	if (tier.edgeRoles?.includes('party')) return { reason: 'has a party wall' };
	return describe(envelope, tier, field);
}

function describe(envelope: Envelope, tier: TierVolume, field: AnalyticField): AnalyticVerdict {
	const { ring, bottomY, topY } = tier;
	const authored = extractBrutalist(envelope.params);
	const [west, east] = span(ring.map(([x]) => x));
	const [north, south] = span(ring.map(([, z]) => z));
	const size: Vec3 = [east - west, topY - bottomY, south - north];
	const shrink = field === 'twist' ? twistScale(size) : 1;
	const [width, length] = [size[0] * shrink, size[2] * shrink];
	const depth = Math.min(authored.depth, Math.min(width, length) * 0.12);
	if (chartWidth(Math.min(width, length), depth) < MIN_CHART)
		return { reason: 'is too narrow for its relief' };
	const design = { ...authored, depth, order: field === 'menger' ? 1 : authored.order };
	const rows = orderRows(envelope, design);
	if (!rows) return { reason: 'is too low for a storey between base and crown' };
	const wall = field === 'menger' ? spongeGrid : wallGrid;
	const roof = roofGrid(width, length, design.crown, field === 'menger' ? 3 : 1);
	const kinds = [wall(length, rows, design), roof, wall(width, rows, design)];
	const center: Vec3 = [(west + east) / 2, (bottomY + topY) / 2, (north + south) / 2];
	const origin = [center[0], bottomY + rows.center, center[2], envelope.seed % 4096];
	const shared = [origin, ...profile(field, design), form(field, design, size, rows.floor)];
	return { spec: { center, size, payload: packSpec(kinds, shared) } };
}

/** Largest scale at which the footprint, turned by `TURN`, stays inside of the authored box. */
function twistScale([width, , length]: Vec3): number {
	const [cos, sin] = [Math.cos(TURN), Math.sin(TURN)];
	const across = width / (width * cos + length * sin);
	return CLEARANCE * Math.min(across, length / (width * sin + length * cos));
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

/** Edge and slab dimensions: `corner, fillet, opening radius, splay`, then `slabs`. */
function profile(field: AnalyticField, { depth, gradient }: BrutalistParams): number[][] {
	const fillet = Math.min(0.4, Math.max(0.1, depth * 0.24));
	const { corner, splay, slab } = DETAIL;
	const pane = fillet * 0.3;
	// Sponge openings are square and hold no slab bands, so the setback lies behind every relief.
	if (field === 'menger')
		return [
			[corner, fillet / 2, 0.04, 0],
			[slab, 1e4, 0, pane]
		];
	return [
		[corner, fillet, fillet * 1.6, splay],
		[slab, depth * 0.5, gradient, pane]
	];
}

/** Values of one field only: `bore, coffer depth` of the sponge or `turn and shift per meter`. */
function form(field: AnalyticField, design: BrutalistParams, size: Vec3, floor: number): number[] {
	if (field === 'fillet') return [0, 0, 0, 0];
	if (field === 'menger') {
		const bore = Math.min(0.24, Math.max(1 / 6, Math.sqrt(1 - design.solid) / 2 - 0.06));
		return [bore, Math.min(floor / 9, design.depth * 0.4), 0, 0];
	}
	const rate = (2 * TURN) / size[1];
	// The corner of the hull moves fastest, so its shift bounds the shear at every point.
	const shift = (rate * Math.hypot(size[0], size[2])) / 2;
	return [design.gradient < 0 ? -rate : rate, shift, 0, 0];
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
