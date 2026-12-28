/** Folds the walls into vertical wells whose depths follow a number-theoretic diffuser sequence. */

import { hashSeed, rng } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { FoldBounds } from '../core/brutalist-frame.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import { buildFold } from '../core/fold-body.ts';
import { type FoldProfile, foldBays, foldDepth } from '../core/fold-fit.ts';
import { soffitCrown } from '../core/fold-roof.ts';
import type { FoldStation, FoldWall } from '../core/fold-site.ts';
import { apertureCavity } from '../core/glazing-seat.ts';
import { fitPrime, residueWells } from './acoustic-wells.ts';

const CHAMFER = 0.075;
/** Pier width of a bay as a share of its span, before the authored solid share applies. */
const PIER = 0.3;
/** Wells at least this deep, as a share of the deepest one, carry storey windows. */
const GLAZED = 0.8;
/** Share of the depth that a full gradient takes away at one end of the wall. */
const TAPER = 0.5;
/** Seeded depth shares of the giant orders, which alternate between deep and shallow. */
const DEEP_ORDER = [0.88, 1] as const;
const SHALLOW_ORDER = [0.42, 0.6] as const;
/** Share of the depth that every well also loses toward both ends of its giant order. */
const ORDER_STEP = 0.14;
/** Least depth share of the wells in the ground storey, whose foyer runs behind the piers. */
const FOYER = 0.7;
/** Distance in meters at which the faces of a well shade each other. */
const SHADE = 0.25;

/** One bay of wells: the depth share of every slot and the metric layout around it. */
interface WellBay {
	readonly wells: readonly number[];
	/** First well edge and well width in meters. */
	readonly start: number;
	readonly width: number;
	/** Chamfer width in meters, and the same length as a share of the well depth. */
	readonly chamfer: number;
	readonly bevel: number;
}

/** Builds residue wells on straight walls or around a drum; `pattern: 'root'` takes primitive roots. */
export function buildAcoustic(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	return buildFold(
		tier,
		design,
		lod,
		(bounds) => acousticProfile(bounds, design, lod, tier.seed),
		drum
	);
}

function acousticProfile(
	bounds: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	seed: number
): FoldProfile {
	const depth: FoldProfile['depth'] = ({ fold }, wall, y) => {
		const { frame, pitch, reach = Infinity } = wall;
		const full = Math.min(foldDepth(pitch, design), frame.clearance * 0.29, reach);
		if (y < bounds.base && fold > 0 && hasFoyer(wall)) return full * (FOYER + (1 - FOYER) * fold);
		const order = lod === 2 ? 1 : orderRelief(y, bounds, design.order, seed);
		return fold * full * taper(y / bounds.height, design.gradient) * order;
	};
	return {
		bays: foldBays(design),
		stations: (pitch, index, count, key) => {
			const turn = rng(hashSeed(seed, 'acoustic', key), `bay/${index}`)();
			const bay = wellBay(pitch, index, count, design, turn);
			return lod === 2 ? distantStations(bay) : wellStations(bay, lod === 0);
		},
		depth,
		shade: (station, wall, y) => apertureCavity(SHADE, depth(station, wall, y)),
		planar: true,
		plain: true,
		coarse: [],
		roof: (site, body) => soffitCrown(site, body, bounds, design)
	};
}

/** Whether the ground wells may deepen; those of a single bay would meet around the corners. */
function hasFoyer({ frame, pitch }: FoldWall): boolean {
	return frame.circle !== undefined || frame.width > pitch * 1.5;
}

/** Positive gradients calm the wall toward the crown, negative ones toward the ground. */
function taper(rise: number, gradient: number): number {
	return 1 - TAPER * Math.abs(gradient) * (gradient > 0 ? rise : 1 - rise);
}

/** Every giant order keeps one depth, alternating down from a deep one below the crown. */
function orderRelief(
	y: number,
	{ base, head, datum, floor }: FoldBounds,
	order: number,
	seed: number
): number {
	const foot = datum + floor * Math.floor((base - datum) / floor + 1e-8);
	const groupAt = (rise: number) => Math.max(0, Math.floor(rise / (order * floor)));
	const group = groupAt(y - foot);
	const phase = (y - foot) / (order * floor);
	const swell = 1 - ORDER_STEP * (0.5 + 0.5 * Math.cos(2 * Math.PI * phase));
	const [least, most] = (groupAt(head - foot) - group) % 2 === 0 ? DEEP_ORDER : SHALLOW_ORDER;
	return swell * (least + (most - least) * rng(seed, `acoustic-order/${group}`)());
}

/** Fits the period between two half piers; piers at the wall ends clear the wells around the corner. */
function wellBay(
	pitch: number,
	index: number,
	count: number,
	design: TierDesign,
	turn: number
): WellBay {
	const depth = foldDepth(pitch, design);
	const pier = pitch * PIER * design.solid;
	const wells = residueWells(fitPrime(pitch - pier), design.pattern === 'root', turn);
	const corner = Math.max(pier / 2, Math.min(depth + 0.2, pitch * (count === 1 ? 0.2 : 0.34)));
	const start = index === 0 ? corner : pier / 2;
	const end = pitch - (index === count - 1 ? corner : pier / 2);
	const width = (end - start) / (wells.length - 1);
	const chamfer = Math.min(CHAMFER, width * 0.2);
	return { wells, start, width, chamfer, bevel: chamfer / depth };
}

/** Steps from well to well with paired stations, which stand on the same plumb line. */
function wellStations(bay: WellBay, chamfered: boolean): FoldStation[] {
	const { wells, start, width, chamfer, bevel } = bay;
	return wells.flatMap((from, i) => {
		const to = wells[i + 1] ?? 0;
		if (from === to) return [];
		const u = start + i * width;
		const opening = to >= GLAZED;
		if (!chamfered)
			return [
				{ u, fold: from },
				{ u, fold: to, opening }
			];
		// The chamfer breaks the convex edge of a step, an equal cove fills its blind corner.
		const side = Math.min(bevel, Math.abs(to - from) * 0.4);
		if (to > from)
			return [
				{ u: u - chamfer, fold: from, arris: true },
				{ u, fold: from + side },
				{ u, fold: to - side },
				{ u: u + chamfer, fold: to, opening }
			];
		return [
			{ u: u - chamfer, fold: from },
			{ u, fold: from - side },
			{ u, fold: to + side, arris: true },
			{ u: u + chamfer, fold: to, opening }
		];
	});
}

/** Joins the deepest wells into one splayed recess per bay. */
function distantStations({ wells, start, width }: WellBay): FoldStation[] {
	const deep = wells.map((_, i) => i).filter((i) => wells[i] >= GLAZED);
	return [
		{ u: start, fold: 0 },
		{ u: start + (deep[0] - 1) * width, fold: 1, opening: true },
		{ u: start + deep[deep.length - 1] * width, fold: 1 },
		{ u: start + (wells.length - 1) * width, fold: 0 }
	];
}
