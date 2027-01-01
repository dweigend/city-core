/** Solves the water of one Flora node: roofs, free ground, cisterns, irrigation and walls (A3, A7). */

import type { SiteClimate } from '../contracts/cohort.ts';
import type { FloraSurfaces, PlantingSurface } from '../contracts/surfaces.ts';
import { balanceIrrigation, type IrrigationBalance } from './cistern-balance.ts';
import { computeExposure } from './exposure.ts';
import type { HydrologyPlan, MassBalance, SurfaceExposure } from './hydrology-types.ts';
import { type DeckWater, solveDeck, solveGround, spillOntoWalls } from './roof-runoff.ts';
import { solveWall, type WallWater } from './wall-runoff.ts';

/** Structural weather and watering inputs. */
export interface HydrologyInputs {
	/** Rainfall in [0, 1]; 1 is a wet Central European year. */
	readonly rainfall: number;
	/** Drip rate in [0, 1] of its nominal value. */
	readonly irrigation: number;
	/** Direction the wind blows toward, in degrees from +X toward +Z. */
	readonly windDir: number;
}

/** Annual precipitation in millimeters at full rainfall. */
const MAX_RAIN_MM = 1140;
const TEMPERATE = { windSpeedMs: 4.21, latitudeDeg: 50, evapRate: 0.58 } as const;
/** Water score of bare mineral substrate. */
const RETENTION = 0.45;

/** Solves exposure, water distribution and the mass balance over all surfaces. */
export function planHydrology(surfaces: FloraSurfaces, inputs: HydrologyInputs): HydrologyPlan {
	const climate: SiteClimate = {
		...TEMPERATE,
		annualRainMm: inputs.rainfall * MAX_RAIN_MM,
		rainFromDeg: (inputs.windDir + 180) % 360
	};
	const exposure = computeExposure(surfaces, climate);
	const decks = surfaces.decks.map((deck) =>
		solveDeck(deck, exposureOf(exposure, deck.key), climate, RETENTION)
	);
	// Callers outside the type check may still omit `grounds`.
	const grounds = (surfaces.grounds ?? []).map((ground) =>
		solveGround(ground, exposureOf(exposure, ground.key), climate, RETENTION)
	);
	const { cisterns, dripLines } = surfaces;
	const irrigation = balanceIrrigation(cisterns, dripLines, decks, inputs.irrigation);
	const walls = solveWalls(surfaces, exposure, climate, decks, irrigation);
	const solved = [...decks, ...grounds, ...walls].map(({ hydrology }) => hydrology);
	return Object.freeze({
		surfaces: new Map(solved.map((hydrology) => [hydrology.surfaceKey, hydrology])),
		cisterns: irrigation.cisterns,
		massBalance: balanceOf(surfaces, [...decks, ...grounds], irrigation, walls)
	});
}

function solveWalls(
	{ walls, links, dripLines }: FloraSurfaces,
	exposure: ReadonlyMap<string, SurfaceExposure>,
	climate: SiteClimate,
	decks: readonly DeckWater[],
	{ supply }: IrrigationBalance
): WallWater[] {
	const spill = spillOntoWalls(walls, links, decks);
	return walls.map((wall) =>
		solveWall({
			wall,
			exposure: exposureOf(exposure, wall.key),
			climate,
			retention: RETENTION,
			spill: spill.get(wall.key) ?? new Float64Array(),
			dripLines: dripLines.filter(({ wallKey }) => wallKey === wall.key),
			supply: supply.get(wall.building) ?? 0
		})
	);
}

/** Water drawn from a cistern was counted as rain before, so only mains water is new input. */
function balanceOf(
	{ links }: FloraSurfaces,
	decks: readonly DeckWater<PlantingSurface>[],
	{ cisterns, overflowLiters, mainsLiters }: IrrigationBalance,
	walls: readonly WallWater[]
): MassBalance {
	const drained = new Set(links.filter(({ kind }) => kind === 'spill').map((link) => link.fromKey));
	const unlinked = decks.filter(({ deck }) => !drained.has(deck.key));
	const inputLiters = mainsLiters + total([...decks, ...walls], ({ rainLiters }) => rainLiters);
	const absorbedLiters = total([...decks, ...walls], (surface) => surface.absorbedLiters);
	const storedLiters = total(cisterns, (cistern) => cistern.storedLiters);
	const dischargedLiters =
		overflowLiters +
		total(unlinked, ({ spilledLiters }) => spilledLiters) +
		total(walls, (wall) => wall.dischargedLiters);
	const missing = inputLiters - absorbedLiters - storedLiters - dischargedLiters;
	return {
		inputLiters,
		mainsLiters,
		absorbedLiters,
		storedLiters,
		dischargedLiters,
		relativeError: inputLiters > 0 ? Math.abs(missing) / inputLiters : 0
	};
}

function total<T>(items: readonly T[], litersOf: (item: T) => number): number {
	return items.reduce((sum, item) => sum + litersOf(item), 0);
}

function exposureOf(map: ReadonlyMap<string, SurfaceExposure>, key: string): SurfaceExposure {
	const exposure = map.get(key);
	if (!exposure) throw new RangeError(`Surface "${key}" has no exposure`);
	return exposure;
}
