/** Fits and packs one analytic building at structure cadence (A8), without allocating GPU resources. */

import type { Envelope } from '../../../sim/envelope/envelope.ts';
import { analyticBox, orderRows } from '../../../sim/grammars/brutalist/core/analytic-spec.ts';
import type { BrutalistParams } from '../../../sim/grammars/index.ts';
import type { Vec3 } from '../../../sim/ports.ts';
import type { AnalyticField } from '../../envelope-style-options.ts';
import { chartWidth, type FaceGrid, roofGrid, spongeGrid, wallGrid } from './analytic-grid.ts';

/** Uniform inputs of one analytic building. */
export interface AnalyticSpec {
	/** Center of the box hull in world meters. */
	readonly center: Vec3;
	/** Width, height and depth of the hull in meters. */
	readonly size: Vec3;
	/** Packed relief vectors; see `packSpec()` for the layout. */
	readonly payload: Float32Array;
}

/** Either the inputs of the analytic view or the reason why the building keeps its mesh. */
export type AnalyticVerdict = { readonly spec: AnalyticSpec } | { readonly reason: string };

/** Vec4 slots shared by the structural payload, the shadow proxy and the live TSL uniforms. */
export const SLOT = {
	sideBounds: 2,
	frontBounds: 8,
	origin: 9,
	rounding: 10,
	slabs: 11,
	form: 12,
	finish: 13,
	optics: 14,
	sun: 15,
	hull: 16
} as const;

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
	const box = analyticBox(envelope);
	if ('reason' in box) return box;
	const { center, size, bottomY, design: authored } = box;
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
	const kinds = [wall(length, rows, design), roof, wall(width, rows, design)] as const;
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
function packSpec(
	kinds: readonly [FaceGrid, FaceGrid, FaceGrid],
	shared: readonly number[][]
): Float32Array {
	const faces = kinds.flatMap(({ cell, count, half, depth, floor, bounds }) => [
		...cell,
		...count,
		...half,
		depth,
		floor,
		...bounds,
		0
	]);
	return Float32Array.of(...faces, ...shared.flat());
}
