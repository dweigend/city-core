/** Splits the rain on decks and free ground into absorbed, captured and spilled water. */

import type { SiteClimate } from '../contracts/cohort.ts';
import { createSurfaceField, meanField } from '../contracts/surface-field.ts';
import type {
	DeckSurface,
	GroundSurface,
	PlantingSurface,
	SurfaceLink,
	WallSurface
} from '../contracts/surfaces.ts';
import { HYDROLOGY_CELL } from './exposure.ts';
import type { SurfaceExposure, SurfaceHydrology } from './hydrology-types.ts';

/** Water state and budget of one deck or ground in liters. */
export interface DeckWater<Surface extends PlantingSurface = DeckSurface> {
	readonly deck: Surface;
	readonly hydrology: SurfaceHydrology;
	readonly rainLiters: number;
	readonly absorbedLiters: number;
	/** Runoff that gutters lead into a cistern. */
	readonly capturedLiters: number;
	/** Runoff that leaves over the edge. */
	readonly spilledLiters: number;
}

/** Liters per square meter and balance period at one meter of annual rain. */
const RAIN_SCALE = 14;
/** Share of the runoff that the gutters capture. */
const GUTTER_CAPTURE = 0.5;
/** Runoff in liters per square meter that counts as a full water film. */
const FULL_FILM = 12;

/** Solves the balance of one deck. `retention` is the base substrate score in [0, 1]. */
export function solveDeck<Surface extends PlantingSurface>(
	deck: Surface,
	{ sunlight, rain }: SurfaceExposure,
	climate: SiteClimate,
	retention: number
): DeckWater<Surface> {
	const field = () => createSurfaceField(deck.key, deck.width, deck.depth, HYDROLOGY_CELL);
	const fields = { moisture: field(), runoff: field(), retention: field() };
	const { moisture, runoff } = fields;
	const { runoffCoeff } = deck;
	const held = Math.min(1, retention + (1 - runoffCoeff) * 0.45);
	const absorbedShare = (1 - runoffCoeff) * (0.75 + 0.35 * held);
	const cellArea = (deck.width / moisture.cols) * (deck.depth / moisture.rows);
	const rainDepth = (climate.annualRainMm / 1000) * RAIN_SCALE;
	const wind = 1 + 0.08 * climate.windSpeedMs;
	let rainLiters = 0;
	fields.retention.data.fill(held);
	for (let i = 0; i < moisture.data.length; i++) {
		const depth = rainDepth * rain.data[i];
		const evaporation = climate.evapRate * (0.3 + 0.7 * sunlight.data[i]) * wind;
		const absorbed = depth * absorbedShare;
		moisture.data[i] = absorbed / (absorbed + evaporation * (1.2 - 0.5 * held));
		runoff.data[i] = Math.min(1, (depth - absorbed) / FULL_FILM);
		rainLiters += depth * cellArea;
	}
	const excess = rainLiters * (1 - absorbedShare);
	return {
		deck,
		hydrology: { surfaceKey: deck.key, ...fields, sunlight, meanMoisture: meanField(moisture) },
		rainLiters,
		absorbedLiters: rainLiters * absorbedShare,
		capturedLiters: excess * GUTTER_CAPTURE,
		spilledLiters: excess * (1 - GUTTER_CAPTURE)
	};
}

/** Solves natural ground like a deck. It has no gutters, so all its runoff drains away. */
export function solveGround(
	ground: GroundSurface,
	exposure: SurfaceExposure,
	climate: SiteClimate,
	retention: number
): DeckWater<GroundSurface> {
	const water = solveDeck(ground, exposure, climate, retention);
	return { ...water, capturedLiters: 0, spilledLiters: water.capturedLiters + water.spilledLiters };
}

/** Spilled roof water per wall column in liters, by wall key. */
export function spillOntoWalls(
	walls: readonly WallSurface[],
	links: readonly SurfaceLink[],
	decks: readonly DeckWater[]
): ReadonlyMap<string, Float64Array> {
	const spills = links.filter(({ kind }) => kind === 'spill');
	const columns = new Map(
		walls.map(({ key, width }) => [
			key,
			new Float64Array(Math.max(2, Math.ceil(width / HYDROLOGY_CELL)))
		])
	);
	const widths = new Map(walls.map(({ key, width }) => [key, width]));
	for (const { deck, spilledLiters } of decks) {
		const own = spills.filter(({ fromKey }) => fromKey === deck.key);
		const total = own.reduce((sum, { u0, u1 }) => sum + (u1 - u0), 0);
		for (const link of own) {
			const share = (spilledLiters * (link.u1 - link.u0)) / total;
			addSpill(columns.get(link.toKey), widths.get(link.toKey) ?? 1, link, share);
		}
	}
	return columns;
}

function addSpill(
	columns: Float64Array | undefined,
	width: number,
	{ u0, u1 }: SurfaceLink,
	liters: number
): void {
	if (!columns) return;
	const last = columns.length - 1;
	const first = Math.min(last, Math.floor((u0 / width) * columns.length));
	const end = Math.max(first, Math.min(last, Math.ceil((u1 / width) * columns.length) - 1));
	for (let col = first; col <= end; col++) columns[col] += liters / (end - first + 1);
}
