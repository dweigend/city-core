/**
 * Folds the walls as an upright Miura-ori whose creases zigzag from half storey to half storey.
 *
 * Adapted from `city-reference/geometry-fold-miura-ori.ts` after Schenk and Guest 2013, PNAS 110(9),
 * 3276–3281, equations 1–4 (https://doi.org/10.1073/pnas.1217998110). Vertex (column, row) lies at
 * `(column · halfPitch + (row mod 2) · shear, row · rise, (column mod 2) · depth)`. Every valley crease
 * widens into a flat strip for the glass; both sides of a crease keep the same shear, so all facets
 * stay flat parallelograms.
 */

import { hashSeed, rng } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { FoldBounds } from '../core/brutalist-frame.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { buildFold } from '../core/fold-body.ts';
import { type FoldProfile, foldBays, foldDepth } from '../core/fold-fit.ts';
import { soffitCrown } from '../core/fold-roof.ts';
import type { FoldStation } from '../core/fold-site.ts';
import { apertureCavity } from '../core/glazing-seat.ts';

/** Shear of a full gradient as a share of the column step. */
const SHEAR = 0.35;
/** Half width in meters of the blunted ridges. */
const ARRIS_HALF = 0.075;
/** Both jambs of a pane, and the pane recess with a concrete web at a corner, in meters. */
const JAMBS = 0.12;
const PANE_WEB = 0.4;
/** Smallest width in meters of a folded flank or flat valley strip. */
const MIN_FLANK = 0.04;
const MIN_VALLEY = 0.12;
/** Reduction steps that keep the authored crease rows. */
const KEPT_DETAIL = 3;
/** Largest seeded loss of depth of a bay, and seeded shift of its valley as a share of the room. */
const SHALLOW = 0.5;
const DRIFT = 0.75;
/** Distance at which both facets of a valley shade each other, as a share of the bay. */
const CREASE_SHADE = 0.12;
/** Rows that a distant wall keeps. */
const DISTANT_ROWS = 3;

/** Crease row: its elevation in meters and its offset as a share of the shear. */
interface Crease {
	readonly y: number;
	readonly lean: 0 | 1;
}

/** Builds the folded walls; the sign of `gradient` mirrors the lean of the zigzag. */
export function buildOrigami(tier: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	return buildFold(tier, design, lod, (bounds, detail) =>
		origamiProfile(bounds, { ...design, seed: tier.seed }, lod, detail)
	);
}

function origamiProfile(
	bounds: FoldBounds,
	design: TierDesign & { readonly seed: number },
	lod: FacadeLod,
	detail: number
): FoldProfile {
	const creases = creaseRows(bounds, rowRise(bounds, design, detail), lod);
	const rows = creases.slice(1, -1).map(({ y }) => y);
	const depth: FoldProfile['depth'] = ({ fold }, { frame, pitch, reach = Infinity }) =>
		fold * Math.min(foldDepth(pitch, design), frame.clearance * 0.29, reach);
	return {
		bays: foldBays(design),
		stations: (pitch, index, count, key) => {
			const random = rng(hashSeed(design.seed, 'origami', key), `bay/${index}`);
			return columnStations(pitch, index, count, design, [random(), random()]);
		},
		depth,
		shade: (station, wall, y) => apertureCavity(wall.pitch * CREASE_SHADE, depth(station, wall, y)),
		shear: (_, { pitch }, y) =>
			Math.sign(design.gradient) * shift(pitch, design) * leanAt(creases, y),
		lean: (pitch) => shift(pitch, design),
		planar: true,
		turns: rows,
		coarse: rows,
		roof: (site, body) => soffitCrown(site, body, bounds, design)
	};
}

/** Offset in meters of the odd rows along the wall; joined bays keep the authored one. */
function shift(pitch: number, { bay, gradient }: TierDesign): number {
	return (SHEAR * Math.min(pitch, bay) * Math.abs(gradient)) / 2;
}

/** Rows follow half storeys of the order; only a strongly reduced wall joins them. */
function rowRise({ floor }: FoldBounds, { order }: TierDesign, detail: number): number {
	return (order * floor * Math.ceil(detail / KEPT_DETAIL)) / 2;
}

/** Rows from the transfer up, with plumb hems below the first and above the last one. */
function creaseRows({ base, head }: FoldBounds, rise: number, lod: FacadeLod): Crease[] {
	const rows = Math.max(0, Math.floor((head - base) / rise - 0.4));
	// An odd stride keeps the zigzag alternating.
	const thinned = lod === 2 ? Math.ceil(rows / DISTANT_ROWS) : 1;
	const stride = thinned + (thinned % 2 === 0 ? 1 : 0);
	const inner = Array.from({ length: Math.floor(rows / stride) }, (_, i): Crease => {
		return { y: base + (i + 1) * stride * rise, lean: i % 2 === 0 ? 1 : 0 };
	});
	return [{ y: base, lean: 0 }, ...inner, { y: head, lean: 0 }];
}

/** Interpolates the offset between two rows, which keeps the facets flat. */
function leanAt(creases: readonly Crease[], y: number): number {
	const i = creases.findIndex((crease) => crease.y > y);
	if (i <= 0) return 0;
	const from = creases[i - 1];
	const to = creases[i];
	return from.lean + ((to.lean - from.lean) * (y - from.y)) / (to.y - from.y);
}

/**
 * Ridge, flat valley strip and next ridge; bays at the wall ends leave room for the corner. Seeded
 * shares in [0, 1) set the depth and drift of the valley, so that every bay tilts its facets anew.
 */
function columnStations(
	pitch: number,
	index: number,
	count: number,
	design: TierDesign,
	[lift, side]: readonly [number, number]
): FoldStation[] {
	const shear = shift(pitch, design);
	const edge = (corner: boolean) => (corner ? shear + ARRIS_HALF : ARRIS_HALF);
	const left = edge(index === 0);
	const right = pitch - edge(index === count - 1);
	const span = right - left - 2 * MIN_FLANK;
	if (span < MIN_VALLEY) return [];
	const glass = Math.max(0.2, pitch * (1 - design.solid) * 0.42);
	const strip = Math.min(pitch * 0.62, shear + JAMBS + glass, span);
	const middle = (pitch - strip) / 2;
	const room = Math.min(foldDepth(pitch, design) + PANE_WEB + shear, pitch - strip - 0.4);
	const offset = Math.max(0, room - middle);
	const corner = Number(index === 0) - Number(index === count - 1);
	const inner = index > 0 && index < count - 1;
	const drift = inner ? (middle - ARRIS_HALF) * DRIFT * (2 * side - 1) : 0;
	const valley = Math.max(
		left + MIN_FLANK,
		Math.min(right - MIN_FLANK - strip, middle + corner * offset + drift)
	);
	const fold = 1 - SHALLOW * lift;
	return [
		{ u: left, fold: 0 },
		{ u: valley, fold, opening: true },
		{ u: valley + strip, fold },
		{ u: right, fold: 0, arris: true }
	];
}
