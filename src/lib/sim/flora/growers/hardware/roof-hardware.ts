/** Places soil beds on decks and one solar pergola on the highest deck of each building. */

import type { Vec3 } from '../../../ports.ts';
import { hashSeed } from '../../../seeded-random.ts';
import { type DeckSurface, type SurfaceRect, surfaceToWorld } from '../../contracts/surfaces.ts';
import { freeCells, freeRim } from '../../surfaces/free-cells.ts';
import type { HardwareItem, PlantingBed } from './hardware-types.ts';

/** Clear distance in meters between a bed and upper tiers or roof structures. */
const BED_GAP = 0.12;
/** Largest and smallest pergola in meters. */
const PERGOLA = { width: 4.6, depth: 3.2, height: 2.5, minWidth: 2, minDepth: 1.5 } as const;
/** Shift away from the sunny edge as a share of the deck. */
const PERGOLA_SETBACK = 0.12;

/** Rim and soil of one deck inside its planting margin. */
export function plantingBed(deck: DeckSurface): PlantingBed {
	const { margin, width, depth, obstacles } = deck;
	const area = { u0: margin, v0: margin, u1: width - margin, v1: depth - margin };
	const holes = obstacles.map(({ u0, v0, u1, v1 }) => ({
		...{ u0: u0 - BED_GAP, v0: v0 - BED_GAP },
		...{ u1: u1 + BED_GAP, v1: v1 + BED_GAP }
	}));
	return { deck, cells: freeCells(area, holes), rim: freeRim(area, holes) };
}

/** One pergola per building, unless the deck is too small or already built on in its middle. */
export function pergolas(decks: readonly DeckSurface[], seed: number): HardwareItem[] {
	return [...Map.groupBy(decks, ({ building }) => building).values()]
		.map((roofs) => roofs.reduce((top, roof) => (roof.origin[1] > top.origin[1] ? roof : top)))
		.flatMap((deck) => pergolaOn(deck, seed));
}

function pergolaOn(deck: DeckSurface, seed: number): HardwareItem[] {
	const { front, along, isFrontV } = sunnyFrame(deck);
	const [spanU, spanV] = [deck.width - deck.margin * 2, deck.depth - deck.margin * 2];
	const [frontSpan, alongSpan] = isFrontV ? [spanV, spanU] : [spanU, spanV];
	const width = Math.min(PERGOLA.width, alongSpan * 0.62);
	const depth = Math.min(PERGOLA.depth, frontSpan * 0.5);
	if (width < PERGOLA.minWidth || depth < PERGOLA.minDepth) return [];
	const setback =
		-frontSpan * PERGOLA_SETBACK * (dot(front, isFrontV ? deck.v : deck.u) > 0 ? 1 : -1);
	const u = deck.width / 2 + (isFrontV ? 0 : setback);
	const v = deck.depth / 2 + (isFrontV ? setback : 0);
	const [halfU, halfV] = isFrontV ? [width / 2, depth / 2] : [depth / 2, width / 2];
	const footprint = { u0: u - halfU, v0: v - halfV, u1: u + halfU, v1: v + halfV };
	if (deck.obstacles.some((obstacle) => overlaps(obstacle, footprint))) return [];
	const key = `${deck.key}/pergola`;
	return [
		{
			...{ kind: 'pergola', key, origin: surfaceToWorld(deck, u, v, 0), u: along, w: front },
			...{ width, height: PERGOLA.height, depth, seed: hashSeed(seed, 'eco-hardware', key) }
		}
	];
}

/** The deck axis that faces south (+Z) becomes the front. */
function sunnyFrame({ u, v }: DeckSurface) {
	const isFrontV = Math.abs(v[2]) > Math.abs(u[2]);
	const axis = isFrontV ? v : u;
	const side = axis[2] < 0 ? -1 : 1;
	const front: Vec3 = [axis[0] * side, 0, axis[2] * side];
	const along: Vec3 = [front[2], 0, -front[0]];
	return { front, along, isFrontV };
}

function overlaps(a: SurfaceRect, b: SurfaceRect): boolean {
	return a.u0 < b.u1 && a.u1 > b.u0 && a.v0 < b.v1 && a.v1 > b.v0;
}

function dot(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
