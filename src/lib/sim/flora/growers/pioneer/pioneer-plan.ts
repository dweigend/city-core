/** Plans lichens, mosses and joint tufts from the wall cohorts of the succession. */

import { hashSeed } from '../../../seeded-random.ts';
import type { Cohort } from '../../contracts/cohort.ts';
import { packRows } from '../../contracts/pack-rows.ts';
import type { SpeciesId } from '../../contracts/species-types.ts';
import { masonryToWorld, type WallSurface } from '../../contracts/surfaces.ts';
import { pioneerClock } from '../../ecology/timeline.ts';
import type { HydrologyPlan } from '../../hydrology/hydrology-types.ts';
import { growLichens } from './lichen-growth.ts';
import { growMosses } from './moss-growth.ts';
import {
	type LichenSite,
	type MossSite,
	PIONEER_STRIDE,
	type PioneerFounder,
	type PioneerPlan,
	type PioneerSite,
	TUFT_BODY_STRIDE,
	type TuftSite,
	type TuftSpring
} from './pioneer-types.ts';
import { growTufts } from './tuft-growth.ts';
import { WallMicrosites } from './wall-microsites.ts';

/** Share of the cohorts that grows at full amount, so the masonry stays visible. */
const COHORT_SHARE = 0.62;
/** Gap between a lichen and the masonry plane in meters. */
const LICHEN_LIFT = 0.009;

/** Settles all walls. A larger `amount` in [0, 1] keeps every founder and adds new ones. */
export function planPioneers(
	walls: readonly WallSurface[],
	hydrology: HydrologyPlan,
	cohorts: readonly Cohort[],
	amount: number,
	seed: number
): PioneerPlan {
	const byWall = Map.groupBy(cohorts, ({ surfaceKey }) => surfaceKey);
	const lichens: LichenSite[] = [];
	const mosses: MossSite[] = [];
	const tufts: TuftSite[] = [];
	for (const wall of walls) {
		const water = hydrology.surfaces.get(wall.key);
		if (!water) continue;
		const microsites = new WallMicrosites(wall, water);
		const settled = (byWall.get(wall.key) ?? []).filter(({ key }) => isKept(key, amount, seed));
		const foundersOf = (species: SpeciesId) =>
			settled
				.filter(({ speciesId }) => speciesId === species)
				.map((cohort) => founderOf(cohort, seed));
		lichens.push(...growLichens(microsites, foundersOf('krustenflechte'), amount));
		mosses.push(...growMosses(microsites, foundersOf('polstermoos')));
		tufts.push(...growTufts(microsites, foundersOf('fugengras')));
	}
	return Object.freeze({
		lichenCount: lichens.length,
		lichens: packRows(lichens, PIONEER_STRIDE, lichenRow),
		mossCount: mosses.length,
		mosses: packRows(mosses, PIONEER_STRIDE, mossRow),
		tuftCount: tufts.length,
		tufts: packRows(tufts, PIONEER_STRIDE, tuftRow),
		tuftBodies: packRows(tufts, TUFT_BODY_STRIDE, bodyRow)
	});
}

function isKept(key: string, amount: number, seed: number): boolean {
	const roll = (hashSeed(seed, 'pioneer-share', key) % 10_000) / 10_000;
	return roll < amount * COHORT_SHARE;
}

function founderOf(cohort: Cohort, seed: number): PioneerFounder {
	const { key, u, v, moisture, sunlight, vigor, birthYear } = cohort;
	return {
		...{ u, v, moisture, vigor, light: sunlight },
		birth: pioneerClock(birthYear),
		seed: hashSeed(seed, 'pioneer', key)
	};
}

function lichenRow(site: LichenSite): number[] {
	const { wall, u, v, radius, lobes, vigor } = site;
	const position = masonryToWorld(wall, u, v, LICHEN_LIFT);
	return [...position, radius, ...wall.u, lobes, ...wall.w, vigor, ...lifeRow(site, site.light)];
}

function mossRow(site: MossSite): number[] {
	const { wall, u, v, height, radiusU, radiusV } = site;
	const position = masonryToWorld(wall, u, v, 0);
	return [
		...position,
		height,
		...wall.u,
		radiusU,
		...wall.w,
		radiusV,
		...lifeRow(site, site.light)
	];
}

function tuftRow(site: TuftSite): number[] {
	const { spring, spread, droop, isFern } = site;
	const { root, length, direction, axisA } = spring;
	const life = lifeRow(site, isFern ? 1 : 0);
	return [...root, length, ...direction, spread, ...axisA, droop, ...life];
}

function lifeRow({ moisture, birth, phase }: PioneerSite, second: number): number[] {
	return [moisture, second, birth, phase];
}

function bodyRow({ wall, phase, spring }: TuftSite): number[] {
	const { root, axisA, axisB, frequency, damping, compliance }: TuftSpring = spring;
	return [
		...[...root, phase],
		...[...axisA, frequency],
		...[...axisB, damping],
		...[...wall.w, compliance],
		...[spring.maxBend, spring.minBendB]
	];
}
