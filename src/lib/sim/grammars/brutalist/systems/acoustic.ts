/** Folds the walls into vertical wells whose depths follow a number-theoretic diffuser sequence. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { FoldBounds } from '../core/brutalist-frame.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import { buildFold } from '../core/fold-body.ts';
import { type FoldProfile, foldBays, foldDepth } from '../core/fold-fit.ts';
import { soffitCrown } from '../core/fold-roof.ts';
import type { FoldStation } from '../core/fold-site.ts';
import { apertureCavity } from '../core/glazing-seat.ts';

const CHAMFER = 0.075;
/** Pier width of a bay as a share of its span, before the authored solid share applies. */
const PIER = 0.3;
/** Wells at least this deep, as a share of the deepest one, carry storey windows. */
const GLAZED = 0.8;
/** Share of the depth that a full gradient takes away at one end of the wall. */
const TAPER = 0.5;
/** Share of the depth that every well loses where two giant orders meet. */
const ORDER_STEP = 0.14;
/** Primes of the sequence, from the finest period down. */
const PRIMES = [11, 7, 5] as const;
/** Narrowest well in meters that a bay casts. */
const MIN_WELL = 0.45;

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
	return buildFold(tier, design, lod, (bounds) => acousticProfile(bounds, design, lod), drum);
}

function acousticProfile(bounds: FoldBounds, design: TierDesign, lod: FacadeLod): FoldProfile {
	const depth: FoldProfile['depth'] = ({ fold }, { frame, pitch, reach = Infinity }, y) =>
		fold *
		Math.min(foldDepth(pitch, design), frame.clearance * 0.29, reach) *
		taper(y / bounds.height, design.gradient) *
		(lod === 2 ? 1 : orderRelief(y, bounds, design.order));
	return {
		bays: foldBays(design),
		stations: (pitch, index, count) => {
			const bay = wellBay(pitch, index, count, design);
			return lod === 2 ? distantStations(bay) : wellStations(bay, lod === 0);
		},
		depth,
		shade: (station, wall, y) => apertureCavity(MIN_WELL, depth(station, wall, y)),
		planar: true,
		plain: true,
		coarse: [],
		roof: (site, body) => soffitCrown(site, body, bounds, design)
	};
}

/** Positive gradients calm the wall toward the crown, negative ones toward the ground. */
function taper(rise: number, gradient: number): number {
	return 1 - TAPER * Math.abs(gradient) * (gradient > 0 ? rise : 1 - rise);
}

/** Wells run deepest at the middle of a giant order and rise softly toward both of its ends. */
function orderRelief(y: number, { base, datum, floor }: FoldBounds, order: number): number {
	const foot = datum + floor * Math.floor((base - datum) / floor + 1e-8);
	const phase = (y - foot) / (order * floor);
	return 1 - ORDER_STEP * (0.5 + 0.5 * Math.cos(2 * Math.PI * phase));
}

/** Fits the period between two half piers; piers at the wall ends clear the wells around the corner. */
function wellBay(pitch: number, index: number, count: number, design: TierDesign): WellBay {
	const depth = foldDepth(pitch, design);
	const pier = pitch * PIER * design.solid;
	const wells = residueWells(fitPrime(pitch - pier), design.pattern === 'root');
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

/** Largest prime whose `prime - 1` wells fit `span` meters, or the smallest prime on a tight span. */
function fitPrime(span: number): number {
	return PRIMES.find((prime) => span / (prime - 1) >= MIN_WELL) ?? PRIMES[PRIMES.length - 1];
}

/**
 * Depth shares in [0, 1] of one period with `prime` slots; slot 0 is the pier on the wall plane.
 *
 * Adapted from `city-reference/surface-residue-diffuser.ts` after Schroeder 1979, JASA 65(4), 958–963
 * (https://doi.org/10.1121/1.382601), and Schroeder 1980, Physics Today 33(10), 24–30
 * (https://doi.org/10.1063/1.2913787). The port divides by the prime; a facade divides by the largest
 * residue instead, so that the deepest well reaches the authored depth.
 *
 * @param primitive - `true` follows the powers of the smallest primitive root, otherwise the squares.
 */
function residueWells(prime: number, primitive: boolean): readonly number[] {
	const residues = primitive ? rootPowers(prime) : quadraticResidues(prime);
	const largest = Math.max(...residues);
	return residues.map((residue) => residue / largest);
}

function quadraticResidues(prime: number): number[] {
	return Array.from({ length: prime }, (_, n) => (n * n) % prime);
}

/** Powers of the smallest generator, which visit every residue once; other candidates repeat early. */
function rootPowers(prime: number): number[] {
	for (let root = 2; root < prime; root++) {
		const powers = [0, root];
		while (powers[powers.length - 1] !== 1) powers.push((powers[powers.length - 1] * root) % prime);
		if (powers.length === prime) return powers;
	}
	throw new RangeError('Residue wells require an odd prime');
}
