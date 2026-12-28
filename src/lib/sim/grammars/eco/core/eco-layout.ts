/** Tier planning: facade zones, storeys, shared build state and the system builder contract. */

import type { Envelope } from '../../../envelope/envelope.ts';
import type { TierVolume } from '../../../envelope/envelope-volume.ts';
import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { EcoParams, EcoSystem } from '../eco-params.ts';
import { divideStoreys, type StoreyBand } from './eco-bays.ts';
import type { EcoMeshWriter } from './eco-mesh-writer.ts';
import { type EcoSite, planSite } from './eco-site.ts';
import { type EcoWall, planReach, planWalls, type WallReach } from './eco-wall.ts';

export {
	type BaySpan,
	bayBorders,
	clamp,
	divideBays,
	groupStoreys,
	type StoreyBand,
	type StoreyGroup
} from './eco-bays.ts';
export { type EcoSite, sunVector } from './eco-site.ts';
export { type EcoWall, fanned, MITRE_ZONE } from './eco-wall.ts';

/** One planned tier; all heights are tier-local meters above `volume.bottomY`. */
export interface EcoTier extends WallReach {
	readonly volume: TierVolume;
	readonly site: EcoSite;
	/** All walls in ring order, including party walls. */
	readonly walls: readonly EcoWall[];
	/** Walls that receive a facade. */
	readonly dressed: readonly EcoWall[];
	readonly height: number;
	readonly storeys: readonly StoreyBand[];
	/** Lower end of the zone owned by the system builder; the base owns everything below. */
	readonly facadeY0: number;
	/** Storeys between `facadeY0` and `height`. */
	readonly facadeStoreys: readonly StoreyBand[];
	readonly isGround: boolean;
	/** Carries another tier and therefore no crown. */
	readonly isCovered: boolean;
	readonly isDrum: boolean;
	readonly seed: number;
	readonly perimeter: number;
}

/** Mutable counters accumulated during one build. */
export interface BuildCounters {
	walls: number;
	bays: number;
	floors: number;
	openings: number;
}

/** Streams, parameters and counters shared by every builder of one build. */
export interface EcoContext {
	readonly opaque: EcoMeshWriter;
	readonly glass: EcoMeshWriter;
	readonly params: EcoParams;
	readonly lod: FacadeLod;
	readonly counters: BuildCounters;
}

/** Builds the system zone of one tier at every LOD. */
export type EcoSystemBuilder = (ctx: EcoContext, tier: EcoTier) => void;
/** Builders by system; systems without an entry fall back to `buildEcoShell()`. */
export type EcoBuilders = Readonly<Partial<Record<EcoSystem, EcoSystemBuilder>>>;

/** Height of the socle that replaces the base of a single-storey tier, in meters. */
const LOW_BASE = 0.8;
const CONTACT = 1e-3;

/** Plans every tier of an Envelope for the given design. */
export function planEcoTiers(envelope: Envelope, params: EcoParams): EcoTier[] {
	const site = planSite(envelope.volume, params.azimuth);
	return envelope.volume.tiers.map((volume) => planTier(envelope, site, volume));
}

/** Repeatable value in `[0, 1)` for a stable `key` within a tier. */
export function rollOf({ seed, volume }: EcoTier, kind: string, key: string | number): number {
	return hashSeed(seed, `eco-${kind}`, `${volume.tierIndex}/${key}`) / 0x100000000;
}

function planTier(envelope: Envelope, site: EcoSite, volume: TierVolume): EcoTier {
	const { datum, floorHeight, seed, roots } = envelope;
	const { bottomY, topY, tierIndex } = volume;
	const scopes = roots.filter(
		({ label, context }) => label === 'Wall' && context.tier === tierIndex
	);
	const walls = planWalls(scopes, site);
	const storeys = divideStoreys({ bottomY, topY, datum, floorHeight });
	const isGround = bottomY <= site.bottomY + CONTACT;
	const height = topY - bottomY;
	const lowBase = Math.min(LOW_BASE, height * 0.3);
	const baseY = storeys.length > 1 ? storeys[0].y1 : lowBase;
	const facadeY0 = isGround ? baseY : 0;
	const upper = storeys.filter(({ y0 }) => y0 >= facadeY0 - CONTACT);
	const single = { ...storeys[0], y0: facadeY0, height: height - facadeY0 };
	return {
		volume,
		site,
		walls,
		dressed: walls.filter(({ isParty }) => !isParty),
		height,
		storeys,
		facadeY0,
		facadeStoreys: upper.length > 0 ? upper : [single],
		isGround,
		isCovered: envelope.volume.tiers.some(
			(other) => other.bottomY <= topY + CONTACT && other.topY > topY + CONTACT
		),
		isDrum: walls.some(({ facets }) => facets > 1),
		seed,
		perimeter: walls.reduce((sum, { width }) => sum + width, 0),
		...planReach(walls)
	};
}
