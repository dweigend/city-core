/** Headless description of the analytic hero view: eligibility, relief grid and packed uniforms. */

import type { Envelope } from '../../../envelope/envelope.ts';
import type { TierVolume } from '../../../envelope/envelope-volume.ts';
import type { Vec3 } from '../../../ports.ts';
import { foldBounds } from '../brutalist-frame.ts';
import type { BrutalistParams } from '../brutalist-params.ts';
import { extractBrutalist } from '../brutalist-schema.ts';
import { planTiers } from '../brutalist-tier.ts';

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
/** Concrete beside a corner beyond the relief depth, so that recesses of two walls never meet. */
const CORNER_COVER = 0.45;
/** Smallest chart in meters that still carries a bay. */
const MIN_CHART = 2.4;
/** Half height of the solid course between two orders, in meters. */
const COURSE = 0.5;
/** Rounding, slab and roof dimensions in meters; `splay` is the inward taper of a reveal. */
const DETAIL = { corner: 0.14, splay: 0.12, slab: 0.17, coping: 0.42, parapet: 0.9 } as const;
/** Largest turn of a twisted section against the lot in radians, reached at the ground and the top. */
const TURN = Math.PI / 12;
/** Share of the largest inscribed footprint that a twisted section keeps clear of the hull. */
const CLEARANCE = 0.985;
/** Half thickness in meters of the concrete around the largest opening of the sponge. */
const RIB = 0.3;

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
	if (Math.min(width, length) - 2 * (depth + CORNER_COVER) < MIN_CHART)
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

/** One-storey lattice in whole modules of three columns; every third row holds large openings. */
function spongeGrid(chart: number, rows: OrderRows, design: BrutalistParams): FaceGrid {
	const { cell, count, ...face } = wallGrid(chart, rows, { ...design, bay: 3 * rows.floor });
	const column = cell[0] / 3;
	const half = [column / 2 - RIB, rows.floor / 2 - RIB] as const;
	return { ...face, cell: [column, rows.floor], count: [count[0] * 3, rows.count], half };
}

/** The deck behind the coping is a single wide opening of `parts` cells without slab bands. */
function roofGrid(width: number, length: number, crown: number, parts: number): FaceGrid {
	const half = [width / 2 - DETAIL.coping, length / 2 - DETAIL.coping] as const;
	return {
		cell: [(half[0] * 2) / parts, (half[1] * 2) / parts],
		count: [parts, parts],
		half,
		depth: Math.min(DETAIL.parapet, crown * 0.4),
		bounds: [width / 2, length / 2, length / 2],
		floor: 1e4
	};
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

/**
 * Packs vec4 values: per kind (east-west walls, roof, north-south walls) `cell, count`,
 * `half, depth, floor` and `bounds, 0`; then `grid center, seed`, `corner, fillet, opening radius,
 * splay`, `slab half height, slab setback, gradient, pane fillet` and the `form()` of the field.
 */
function packSpec(kinds: readonly FaceGrid[], shared: readonly number[][]): Float32Array {
	const faces = kinds.flatMap(({ cell, count, half, depth, floor, bounds }) =>
		[cell, count, half, depth, floor, bounds, 0].flat()
	);
	return Float32Array.of(...faces, ...shared.flat());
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
