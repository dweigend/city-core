/** Plans the planting of all decks and free ground and packs it with the springs that move it. */

import { hashSeed, rng } from '../../../seeded-random.ts';
import { type ElasticBody, packElasticBodies } from '../../contracts/elastic-bodies.ts';
import { packRows } from '../../contracts/pack-rows.ts';
import type { PlantingSurface } from '../../contracts/surfaces.ts';
import { MIN_AMOUNT } from '../planting-density.ts';
import { DeckBed } from './deck-bed.ts';
import {
	CUSHION_STRIDE,
	type Cushion,
	type DeckPlan,
	type ShrubStem,
	type ShrubTrunk,
	STEM_STRIDE,
	TUSSOCK_STRIDE,
	type Tussock
} from './deck-types.ts';
import { growCushions, growTussocks } from './ground-cover.ts';
import { growShrubs } from './shrub-growth.ts';

/** Stem with the index of the spring that bends it. */
interface PlacedStem {
	readonly trunk: ShrubTrunk;
	readonly stem: ShrubStem;
	readonly body: number;
}

/** Plants all decks. `amount` in [0, 1] sets the number of plants per square meter. */
export function planDeck(
	decks: readonly PlantingSurface[],
	amount: number,
	seed: number
): DeckPlan {
	const density = 0.2 + amount * 0.72;
	const plantings = (amount > MIN_AMOUNT ? decks : []).map((deck) =>
		plantDeck(deck, density, seed)
	);
	const tussocks = plantings.flatMap((planting) => planting.tussocks);
	const cushions = plantings.flatMap((planting) => planting.cushions);
	const shrubs = plantings.flatMap((planting) => planting.shrubs);
	const trunks = shrubs.flat();
	const firstTrunk = tussocks.length + cushions.length;
	const stems = trunks.flatMap((trunk, i) =>
		trunk.stems.map((stem) => ({ trunk, stem, body: firstTrunk + i }))
	);
	return Object.freeze({
		tussockCount: tussocks.length,
		tussocks: packRows(tussocks, TUSSOCK_STRIDE, tussockRow),
		cushionCount: cushions.length,
		cushions: packRows(cushions, CUSHION_STRIDE, cushionRow),
		shrubCount: shrubs.length,
		stemCount: stems.length,
		stems: packRows(stems, STEM_STRIDE, stemRow),
		bodies: packElasticBodies([
			...tussocks.map(tussockBody),
			...cushions.map(cushionBody),
			...trunks.map(trunkBody)
		])
	});
}

/** Large plants claim their ground first and smaller ones fill the gaps. */
function plantDeck(deck: PlantingSurface, density: number, seed: number) {
	const random = rng(hashSeed(seed, 'deck-grow', deck.key));
	const bed = new DeckBed(deck);
	const shrubs = growShrubs(bed, density, random);
	const tussocks = growTussocks(bed, density, random);
	return { shrubs, tussocks, cushions: growCushions(bed, density, random) };
}

function tussockRow({ root, height, radius, yaw, tone, birth }: Tussock): number[] {
	return [...root, height, radius, yaw, tone, birth];
}

function cushionRow({ root, height, radiusX, radiusZ, yaw, tone }: Cushion): number[] {
	return [...root, height, radiusX, radiusZ, yaw, tone];
}

function stemRow({ trunk, stem, body }: PlacedStem): number[] {
	return [
		...[...stem.start, stem.baseRadius],
		...[...stem.control, stem.tipRadius],
		...[...stem.end, trunk.root[1]],
		...[trunk.height, stem.depth, stem.birth, body]
	];
}

function tussockBody({ root, height, phase }: Tussock): ElasticBody {
	return {
		...{ x: root[0], z: root[2], phase },
		frequency: 3.67 / Math.sqrt(Math.max(0.35, height)),
		damping: 0.36,
		compliance: 6.4 + height * 2.2,
		maxBend: Math.min(0.46, height * 0.52)
	};
}

function cushionBody({ root, height, phase }: Cushion): ElasticBody {
	return {
		...{ x: root[0], z: root[2], phase },
		frequency: 6.62,
		damping: 0.62,
		compliance: 2.1,
		maxBend: Math.min(0.06, height * 0.24)
	};
}

function trunkBody({ root, height, phase }: ShrubTrunk): ElasticBody {
	return {
		...{ x: root[0], z: root[2], phase },
		frequency: 4.38 / Math.sqrt(Math.max(0.45, height)),
		damping: 0.42,
		compliance: 4.2 + height * 1.4,
		maxBend: Math.min(0.42, height * 0.34)
	};
}
