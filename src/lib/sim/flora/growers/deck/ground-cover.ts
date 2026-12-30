/** Places drifts of ornamental grass and sedum cushions on one deck. */

import type { Vec2 } from '../../../ports.ts';
import type { DeckBed } from './deck-bed.ts';
import type { Cushion, Tussock } from './deck-types.ts';

const TAU = Math.PI * 2;
/** Plants per square meter at full density. */
const GRASS_COVER = 1.505;
const CUSHION_COVER = 1.5925;
/** Rejected samples before a crowded deck counts as full, per wanted plant. */
const GRASS_TRIES = 9;
const CUSHION_TRIES = 10;
/** Distance in meters over which cushions prefer borders and obstacles. */
const EDGE_REACH = 1.4;
/** Chance of a small cushion right next to a placed one. */
const SATELLITE_CHANCE = 0.48;

/** Places grasses in long diagonal drifts. */
export function growTussocks(bed: DeckBed, density: number, random: () => number): Tussock[] {
	const wanted = Math.floor(bed.area * GRASS_COVER * density);
	const tussocks: Tussock[] = [];
	for (let i = 0; i < wanted * GRASS_TRIES && tussocks.length < wanted; i++) {
		const spot = bed.sample(random);
		const drift = 0.5 + 0.5 * Math.sin(spot[0] * 0.72 + spot[1] * 0.45 + 1.1);
		if (random() > 0.38 + drift * 0.62) continue;
		if (!bed.claim(spot, 0.24 + random() * 0.15, 0.18, 'grass')) continue;
		tussocks.push({
			root: bed.rootAt(spot),
			height: 0.44 + random() * 0.42 + drift * 0.14,
			radius: 0.26 + random() * 0.18,
			yaw: random() * TAU,
			tone: random(),
			phase: random(),
			birth: random() * 0.22
		});
	}
	return tussocks;
}

/** Places cushions, mostly along borders and often in pairs. */
export function growCushions(bed: DeckBed, density: number, random: () => number): Cushion[] {
	const wanted = Math.floor(bed.area * CUSHION_COVER * density);
	const cushions: Cushion[] = [];
	for (let i = 0; i < wanted * CUSHION_TRIES && cushions.length < wanted; i++) {
		const spot = bed.sample(random);
		const affinity = Math.max(0, 1 - bed.edgeDistance(spot) / EDGE_REACH);
		if (random() > 0.45 + affinity * 0.55) continue;
		const radius = 0.24 + random() * 0.24;
		if (!bed.claim(spot, radius * 0.85, 0.14, 'cushion')) continue;
		cushions.push(cushionAt(bed, spot, radius, random));
		if (cushions.length < wanted) cushions.push(...satellite(bed, spot, radius, random));
	}
	return cushions;
}

function satellite(
	bed: DeckBed,
	[u, v]: Vec2,
	neighborRadius: number,
	random: () => number
): Cushion[] {
	if (random() >= SATELLITE_CHANCE) return [];
	const angle = random() * TAU;
	const distance = neighborRadius * (0.78 + random() * 0.35);
	const spot: Vec2 = [u + Math.cos(angle) * distance, v + Math.sin(angle) * distance];
	const radius = neighborRadius * (0.58 + random() * 0.26);
	if (!bed.claim(spot, radius * 0.72, 0.12, 'cushion')) return [];
	return [cushionAt(bed, spot, radius, random)];
}

function cushionAt(bed: DeckBed, spot: Vec2, radius: number, random: () => number): Cushion {
	return {
		root: bed.rootAt(spot),
		height: 0.14 + radius * (0.42 + random() * 0.34),
		radiusX: radius,
		radiusZ: radius * (0.78 + random() * 0.44),
		yaw: random() * TAU,
		tone: random(),
		phase: random()
	};
}
