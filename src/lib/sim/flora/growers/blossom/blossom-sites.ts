/** Finds the strands, stems, cushions and twigs on which blossoms may grow. */

import { ELASTIC_BODY_STRIDE } from '../../contracts/elastic-bodies.ts';
import { SPECIES_CATALOG, SPECIES_LIST } from '../../contracts/species-catalog.ts';
import type { SpeciesId } from '../../contracts/species-types.ts';
import { CLIMB_META_STRIDE, CLIMB_NODES, type ClimbPlan } from '../climbing/climb-types.ts';
import { type DeckPlan, STEM_DEPTH_OFFSET, STEM_STRIDE } from '../deck/deck-types.ts';
import { HANGING_META_STRIDE, HANGING_NODES, type HangingPlan } from '../hanging/hanging-types.ts';
import { BRANCH_META, BRANCH_META_STRIDE, type TreePlan } from '../tree/tree-types.ts';

/** Candidate for one cluster. */
export interface BlossomSite {
	/** Index of the carrying curve or cushion in its plan. */
	readonly host: number;
	/** Random value or position of the host that survives changes to other plants (A6). */
	readonly key: string | number;
	readonly species: SpeciesId;
	/** Chance of a cluster at full amount. */
	readonly chance: number;
	/** Heading in radians and the full angle over which clusters spread around it. */
	readonly heading: number;
	readonly fan: number;
	/** Range of curve stations. Hosts with simulated nodes only carry clusters on nodes. */
	readonly stations: { readonly from: number; readonly to: number; readonly nodes?: number };
}

const FULL_CIRCLE = { heading: 0, fan: Math.PI * 2 } as const;
/** Angle in which clusters on climbers face away from their wall. */
const WALL_FAN = 1;
/** Angle in which clusters of hanging strands face away from their wall. */
const CURTAIN_FAN = Math.PI * 0.8;
/** Shorter climbers in meters carry no blossoms. */
const MIN_CLIMBER = 0.32;
const CLIMB_STATIONS = {
	from: 4 / (CLIMB_NODES - 1),
	to: 10 / (CLIMB_NODES - 1),
	nodes: 7
} as const;
const HANGING_STATIONS = { from: 3 / (HANGING_NODES - 1), to: 1, nodes: 7 } as const;
const TWIG_STATIONS = { from: 0.74, to: 0.99 } as const;

/** Side shoots of all climbers, headed off their wall. */
export function climberSites({ strandCount, meta, species }: ClimbPlan): BlossomSite[] {
	return Array.from({ length: strandCount }, (_, host): BlossomSite[] => {
		const row = host * CLIMB_META_STRIDE;
		const isShoot = meta[row + 10] > 0 && meta[row + 3] >= MIN_CLIMBER;
		if (!isShoot) return [];
		const heading = Math.atan2(meta[row + 2], meta[row]);
		const place = { heading, fan: WALL_FAN, stations: CLIMB_STATIONS };
		const { id } = SPECIES_LIST[species[host]];
		return [{ host, key: meta[row + 7], species: id, chance: 0.85, ...place }];
	}).flat();
}

/** Wisteria racemes on every hanging strand. */
export function curtainSites({ strandCount, meta }: HangingPlan): BlossomSite[] {
	return Array.from({ length: strandCount }, (_, host) => {
		const row = host * HANGING_META_STRIDE;
		const heading = Math.atan2(meta[row + 6], meta[row + 4]);
		const place = { heading, fan: CURTAIN_FAN, stations: HANGING_STATIONS };
		return { host, key: meta[row + 11], species: 'blauregen', chance: 0.95, ...place };
	});
}

/** Outer shoots of roof shrubs and the tops of sedum cushions. */
export function deckSites(deck: DeckPlan): BlossomSite[] {
	const { stemCount, stems, cushionCount, tussockCount, bodies } = deck;
	const shoots = Array.from({ length: stemCount }, (_, host): BlossomSite[] => {
		const row = host * STEM_STRIDE;
		if (stems[row + STEM_DEPTH_OFFSET] !== 2) return [];
		const key = `${stems[row + 8]}/${stems[row + 10]}`;
		const place = { ...FULL_CIRCLE, stations: TWIG_STATIONS };
		return [{ host, key, species: 'dachstrauch', chance: 0.72, ...place }];
	});
	const mounds = Array.from({ length: cushionCount }, (_, host): BlossomSite => {
		const key = bodies.data[(tussockCount + host) * ELASTIC_BODY_STRIDE + 6];
		const place = { ...FULL_CIRCLE, stations: { from: 1, to: 1 } };
		return { host, key, species: 'sedum', chance: 0.9, ...place };
	});
	return [...shoots.flat(), ...mounds];
}

/** Twigs of lindens. Birches carry no blossoms. */
export function treeSites({ branchCount, meta, species }: TreePlan): BlossomSite[] {
	const linden = SPECIES_CATALOG['stadt-linde'].index;
	return Array.from({ length: branchCount }, (_, host): BlossomSite[] => {
		const row = host * BRANCH_META_STRIDE;
		if (species[host] !== linden || meta[row + BRANCH_META.depth] !== 2) return [];
		const place = { ...FULL_CIRCLE, stations: TWIG_STATIONS };
		const key = meta[row + BRANCH_META.phase];
		return [{ host, key, species: 'stadt-linde', chance: 1, ...place }];
	}).flat();
}
