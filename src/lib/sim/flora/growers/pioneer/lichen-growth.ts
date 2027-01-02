/** Grows crustose lichens: founder rosettes with satellite colonies on dry, sunny masonry. */

import { rng } from '../../../seeded-random.ts';
import { LAST_BIRTH } from '../../ecology/timeline.ts';
import type { LichenSite, PioneerFounder, PioneerSpot } from './pioneer-types.ts';
import type { WallMicrosites } from './wall-microsites.ts';

/** Moisture and light window; the lower bound allows for rounding of stored fields. */
const NICHE = { minMoisture: 0.08 - 1e-6, maxMoisture: 0.55, minLight: 0.35 } as const;
const MIN_RADIUS = 0.035;
const MAX_SATELLITES = 24;
const COLONY_REACH = 0.42;
/** Runoff washes spores downward, so colonies stretch along the fall line. */
const WASH_STRETCH = 1.5;

/** Settles one wall. `density` in [0, 1] sets the size of the colonies. */
export function growLichens(
	microsites: WallMicrosites,
	cohortFounders: readonly PioneerFounder[],
	density: number
): LichenSite[] {
	const founders = cohortFounders.filter(({ u, v }) =>
		microsites.isClear(u, v, MIN_RADIUS, MIN_RADIUS)
	);
	const sites: LichenSite[] = [];
	for (const founder of founders) {
		const random = rng(founder.seed, 'founder');
		const radius = 0.08 + 0.12 * founder.vigor * random();
		sites.push(...rosette(microsites, sites, founder, radius, random));
	}
	for (const founder of founders) growColony(microsites, sites, founder, density);
	return sites;
}

/** Many colonies stay small and a few grow old and large. */
function growColony(
	microsites: WallMicrosites,
	sites: LichenSite[],
	founder: PioneerFounder,
	density: number
): void {
	const random = rng(founder.seed, 'colony');
	const count = Math.round(MAX_SATELLITES * founder.vigor * density * random() ** 2) + 1;
	for (let i = 0; i < count; i++) {
		const angle = random() * Math.PI * 2;
		const reach = COLONY_REACH * (0.25 + 0.75 * random());
		const spot = microsites.spotAt(
			founder.u + Math.cos(angle) * reach,
			founder.v + Math.sin(angle) * reach * WASH_STRETCH
		);
		const radius = MIN_RADIUS + 0.075 * random();
		if (!isHabitat(spot)) continue;
		const birth = Math.min(LAST_BIRTH, founder.birth + 0.3 * random());
		sites.push(...rosette(microsites, sites, { ...founder, ...spot, birth }, radius, random));
	}
}

/** Shrinks a rosette until it fits between openings and neighbors, or leaves it out. */
function rosette(
	microsites: WallMicrosites,
	neighbors: readonly LichenSite[],
	{ u, v, moisture, light, vigor, birth }: PioneerFounder,
	wantedRadius: number,
	random: () => number
): LichenSite[] {
	const lobes = 8 + Math.floor(random() * 3);
	const phase = random();
	let gap = wantedRadius;
	for (const site of neighbors) {
		const reach = gap + site.radius;
		const du = site.u - u;
		const dv = site.v - v;
		if (du * du + dv * dv < reach * reach) gap = Math.hypot(du, dv) - site.radius;
	}
	if (gap < MIN_RADIUS) return [];
	const radius = microsites.isClear(u, v, gap, gap) ? gap : MIN_RADIUS;
	if (!microsites.isClear(u, v, radius, radius)) return [];
	const { wall } = microsites;
	return [{ wall, u, v, moisture, light, vigor, birth, phase, radius, lobes }];
}

function isHabitat({ moisture, light }: PioneerSpot): boolean {
	return moisture >= NICHE.minMoisture && moisture <= NICHE.maxMoisture && light > NICHE.minLight;
}
