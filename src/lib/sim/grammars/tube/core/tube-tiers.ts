/** Plans the tiers of an Envelope: walls, storeys, exoskeleton offset, loft and narrow roof. */

import type { Envelope } from '../../../envelope/envelope.ts';
import { type Scope, volumeToScopes } from '../../../envelope/envelope-scope.ts';
import type { EnvelopeVolume, TierVolume } from '../../../envelope/envelope-volume.ts';
import { sampleProfileRing, tierProfile } from '../../../envelope/volume-profile.ts';
import { planSite } from '../../facade/facade-site.ts';
import { planReach, planWalls } from '../../facade/facade-wall.ts';
import { divideStoreys, type StoreyBand } from '../../facade/storey-bays.ts';
import { planLoft, type TierLoft } from './tier-loft.ts';
import type { TubeTier, TubeWall } from './tube-types.ts';
import { roofDepth } from './wall-rays.ts';

const PLINTH = 0.6;
const CONTACT = 1e-3;
/** Highest pole under a podium relative to its inner radius, and its cover in meters. */
const PODIUM = { rise: 0.35, cover: 0.12 } as const;
/** Lowest useful storey at either end of a tier in meters. */
const MIN_STOREY = 0.4;
/** Sun bearing that the shared site plan asks for; tubes ignore it. */
const AZIMUTH = 180;

/** Plans every tier of an Envelope with the exoskeleton axis `exoOffset` meters from the walls. */
export function planTubeTiers(envelope: Envelope, exoOffset: number): TubeTier[] {
	return envelope.volume.tiers.map((volume) => planTier(envelope, volume, exoOffset));
}

function planTier(envelope: Envelope, source: TierVolume, exoOffset: number): TubeTier {
	const { datum, floorHeight, seed } = envelope;
	const loft = planLoft(source);
	const volume = loft ? referenceVolume(source, loft) : source;
	const { bottomY, topY } = volume;
	const scopes = uprightScopes(envelope, volume);
	const site = planSite(envelope.volume, AZIMUTH);
	const walls = planWalls(scopes, site).map((wall): TubeWall => (loft ? { ...wall, loft } : wall));
	const height = topY - bottomY;
	const storeys = divideStoreys({ bottomY, topY, datum, floorHeight });
	const isGround = bottomY <= site.bottomY + CONTACT;
	const facadeY0 = loft?.foot || (isGround ? Math.min(PLINTH, height * 0.2) : 0);
	const tier: TubeTier = {
		volume,
		scopes,
		walls,
		dressed: walls.filter(({ isParty }) => !isParty),
		height,
		storeys,
		facadeY0,
		facadeStoreys: clipStoreys(storeys, facadeY0),
		isGround,
		isCovered: carriesTier(envelope.volume, source),
		seed,
		exo: Math.min(exoOffset, planReach(walls).outReach),
		loft
	};
	return loft ? { ...tier, roof: planRoof(envelope, source, tier) } : tier;
}

/** Upright prism on the widest ring, up to the narrowest ring that carries a facade. */
function referenceVolume(volume: TierVolume, { reference, head }: TierLoft): TierVolume {
	const { profile, ...upright } = volume;
	return { ...upright, ring: reference, topY: volume.bottomY + head };
}

/** Flat top ring, or a low podium that hides a flat pole; steep tips carry no plant. */
function planRoof(envelope: Envelope, source: TierVolume, tier: TubeTier): TubeTier {
	const { bottomY, topY } = source;
	const ring = sampleProfileRing(tierProfile(source), bottomY + tier.height);
	const rise = topY - bottomY - tier.height;
	const scopes = uprightScopes(envelope, { ...tier.volume, ring });
	const walls = planWalls(scopes, planSite(envelope.volume, AZIMUTH));
	const reach = Math.min(...walls.map((wall) => roofDepth({ scopes }, wall, wall.width / 2))) / 2;
	const isTip = rise > reach * PODIUM.rise;
	const height = tier.height + (rise < CONTACT || isTip ? 0 : rise + PODIUM.cover);
	const { loft, ...upright } = tier;
	return {
		...upright,
		volume: { ...tier.volume, ring, topY: bottomY + height },
		scopes,
		walls,
		dressed: walls.filter(({ isParty }) => !isParty),
		height,
		isCovered: tier.isCovered || isTip,
		isApex: true
	};
}

/** Walls follow the ring that the caps fill, so tapered volumes are built as upright tiers. */
function uprightScopes(
	{ volume, floorHeight, datum }: Envelope,
	{ profile, ...upright }: TierVolume
): readonly Scope[] {
	return volumeToScopes({ ...volume, tiers: [upright] }, floorHeight, datum);
}

function carriesTier({ tiers }: EnvelopeVolume, { topY }: TierVolume): boolean {
	return tiers.some((other) => other.bottomY <= topY + CONTACT && other.topY > topY + CONTACT);
}

/** Moves the lowest storeys above the plinth; slivers join the storey above or below. */
function clipStoreys(storeys: readonly StoreyBand[], y0: number): StoreyBand[] {
	const bands: StoreyBand[] = [];
	let floor = y0;
	storeys.forEach((storey, i) => {
		const isLast = i === storeys.length - 1;
		const isSliver = storey.y1 - floor < MIN_STOREY;
		if (isSliver && !isLast) return;
		const previous = bands[bands.length - 1];
		if (isSliver && previous) {
			bands[bands.length - 1] = { ...previous, y1: storey.y1, height: storey.y1 - previous.y0 };
			return;
		}
		bands.push({ ...storey, y0: floor, height: storey.y1 - floor });
		floor = storey.y1;
	});
	return bands;
}
