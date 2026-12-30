/** Plans blossom and fruit clusters on climbers, hanging strands, roofs and trees. */

import { hashSeed, rng } from '../../../seeded-random.ts';
import { packRows } from '../../contracts/pack-rows.ts';
import { SPECIES_CATALOG } from '../../contracts/species-catalog.ts';
import type { SpeciesId } from '../../contracts/species-types.ts';
import type { ClimbPlan } from '../climbing/climb-types.ts';
import type { DeckPlan } from '../deck/deck-types.ts';
import type { HangingPlan } from '../hanging/hanging-types.ts';
import type { TreePlan } from '../tree/tree-types.ts';
import {
	type BlossomSite,
	climberSites,
	curtainSites,
	deckSites,
	treeSites
} from './blossom-sites.ts';
import {
	BLOSSOM_STRIDE,
	type BlossomHost,
	type BlossomLayer,
	type BlossomPlan
} from './blossom-types.ts';

/** Grown plants that carry blossoms. */
export interface BlossomHosts {
	readonly climbing: ClimbPlan;
	readonly hanging: HangingPlan;
	readonly deck: DeckPlan;
	readonly tree: TreePlan;
}

/** Mean length and radius of a cluster in meters. */
const CLUSTER_SIZE: Partial<Record<SpeciesId, readonly [length: number, radius: number]>> = {
	'wilder-wein': [0.39, 0.12],
	blauregen: [0.82, 0.135],
	kletterhortensie: [0.28, 0.235],
	'stadt-linde': [0.34, 0.192],
	dachstrauch: [0.24, 0.165],
	sedum: [0.14, 0.09]
};
/** Reach of a cluster from its host in meters. */
const REACH: Readonly<Record<BlossomHost, number>> = {
	climbing: 0.24,
	hanging: 0.105,
	deck: 0.105,
	tree: 0.105
};
/** Days over which the clusters of one species open. */
const BLOOM_SPREAD = 9;
/** Roof shrubs open earlier than their calendar on average. */
const SHRUB_LEAD = 12;

/** Plans all clusters. A larger `amount` in [0, 1] keeps every cluster and adds new ones. */
export function planBlossoms(hosts: BlossomHosts, amount: number, seed: number): BlossomPlan {
	const layer = (host: BlossomHost, sites: readonly BlossomSite[]): BlossomLayer => {
		const rows = sites.flatMap((site) => clusterRow(host, site, amount, seed));
		return { count: rows.length, clusters: packRows(rows, BLOSSOM_STRIDE, (row) => row) };
	};
	const layers = {
		climbing: layer('climbing', climberSites(hosts.climbing)),
		hanging: layer('hanging', curtainSites(hosts.hanging)),
		deck: layer('deck', deckSites(hosts.deck)),
		tree: layer('tree', treeSites(hosts.tree))
	};
	const total = Object.values(layers).reduce((sum, { count }) => sum + count, 0);
	return Object.freeze({ total, ...layers });
}

/** Packs the cluster of a site, or nothing where the site stays bare. */
function clusterRow(
	hostKind: BlossomHost,
	{ host, key, species, chance, heading, fan, stations }: BlossomSite,
	amount: number,
	seed: number
): number[][] {
	const random = rng(hashSeed(seed, `blossom-${hostKind}`, key), species);
	const size = CLUSTER_SIZE[species];
	if (!size || random() >= amount * chance) return [];
	const scale = 0.76 + random() * 0.48;
	const { index, clusterKind } = SPECIES_CATALOG[species];
	const { from, to, nodes } = stations;
	const along = random();
	const share = nodes === undefined ? along : Math.floor(along * nodes) / (nodes - 1);
	const lead = species === 'dachstrauch' ? SHRUB_LEAD : 0;
	return [
		[
			...[host, from + (to - from) * share, heading + (random() - 0.5) * fan],
			REACH[hostKind] * scale,
			...[index, clusterKind, size[0] * scale, size[1] * scale],
			...[random() * Math.PI * 2, (random() - 0.5) * BLOOM_SPREAD - lead]
		]
	];
}
