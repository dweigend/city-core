/** Fits a child-lattice roof monitor or lantern to the highest available tier. */

import { offsetRing, ringCentroid, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import { sampleProfileRing } from '../../envelope/volume-profile.ts';
import type { Vec2 } from '../../ports.ts';
import type { FacadeLod } from '../facade/facade-types.ts';
import { largestRectangle } from './industrial-inscribed-rectangle.ts';
import type { IndustrialMeshWriter } from './industrial-mesh.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { emitDeck } from './industrial-roof.ts';
import {
	atHeight,
	type PartyClearance,
	partyClearance,
	section,
	xyz
} from './industrial-sections.ts';
import { SurfaceMeta } from './industrial-surfaces.ts';
import { type BuildingLattice, buildTier, type TierLattice, turn } from './industrial-topology.ts';

const MIN_CROWN_RADIUS = 0.62;
const LANTERN_SCALE = 0.64;
const MONITOR_SCALE = 0.43;
const LANTERN_MAX_HEIGHT = 2.45;
const MONITOR_MAX_HEIGHT = 1.8;
const CROWN_HEIGHT_RATIO = 0.75;
const LANTERN_CAP_RATIO = 0.61;
/** Reach of a lantern roof beyond its drum, past every rib face, and its edge height in meters. */
const EAVES = 0.2;
const FASCIA = 0.1;
const TRUNCATE_RADIUS_RATIO = 0.33;
const MIN_TOP_STOREY = 0.65;

type CrownPlan = {
	readonly body: BuildingLattice;
} & (
	| { readonly drum: TierLattice; readonly apex?: number; readonly clearance: PartyClearance }
	| { readonly drum?: undefined }
);

/** Selects a crown and, for lanterns, opens a matching flat shoulder below the drum. */
export function planCrown(
	lattice: BuildingLattice,
	mode: IndustrialParams['crown'],
	lod: FacadeLod
): CrownPlan {
	const tier = lattice.tiers.reduce((highest, current) =>
		highest.volume.topY >= current.volume.topY ? highest : current
	);
	if (mode === 'off' || (mode === 'auto' && tier.volume.openTop && tier.profile.length <= 2)) {
		return { body: lattice };
	}
	return fitCrown(lattice, tier, mode === 'lantern' || tier.volume.openTop === true, lod);
}

function fitCrown(
	lattice: BuildingLattice,
	tier: TierLattice,
	lantern: boolean,
	lod: FacadeLod
): CrownPlan {
	const top = tier.volume.openTop ? truncate(tier) : tier;
	const sectionRing = top.profile[top.profile.length - 1].ring;
	const radius = ringMeanRadius(sectionRing);
	if (radius < MIN_CROWN_RADIUS) return { body: lattice };
	const ring = fitCrownRing(sectionRing, lantern ? LANTERN_SCALE : MONITOR_SCALE);
	if (!ring) return { body: lattice };
	const bottomY = top.volume.topY;
	const maxHeight = lantern ? LANTERN_MAX_HEIGHT : MONITOR_MAX_HEIGHT;
	const height = Math.min(maxHeight, radius * CROWN_HEIGHT_RATIO);
	const topY = bottomY + height;
	const clearance = partyClearance(tier);
	const apex = lantern ? topY + ringMeanRadius(ring) * LANTERN_CAP_RATIO : undefined;
	const footprint = lantern ? offsetRing(ring, EAVES) : ring;
	if (!footprint.every((point) => clearance(atHeight(point, bottomY)))) return { body: lattice };
	if (apex !== undefined && !clearance(atHeight(ringCentroid(ring), apex)))
		return { body: lattice };
	const drum = crownDrum(lattice, top, ring, height, lantern, lod);
	const body = { tiers: lattice.tiers.map((item) => (item === tier ? top : item)) };
	return { body, drum, apex, clearance };
}

/** The drum height is one storey so that the clerestory is a continuous band. */
function crownDrum(
	lattice: BuildingLattice,
	tier: TierLattice,
	ring: readonly Vec2[],
	height: number,
	lantern: boolean,
	lod: FacadeLod
): TierLattice {
	const bottomY = tier.volume.topY;
	const volume = {
		key: `${tier.volume.key}/crown`,
		tierIndex: lattice.tiers.length,
		ring,
		bottomY,
		topY: bottomY + height,
		isTerrace: false,
		openTop: lantern
	};
	return buildTier(volume, [bottomY, height], lod);
}

/** Roofs the lantern with eaves that cover its ribs: flat soffit, fascia and pyramidal cap. */
export function emitCrownCap(mesh: IndustrialMeshWriter, tier: TierLattice, apex: number): void {
	const { ring, topY } = tier.volume;
	const eaves = offsetRing(ring, EAVES);
	const peak = atHeight(ringCentroid(ring), apex + FASCIA);
	emitDeck(mesh, [eaves], topY, [0, -1, 0], SurfaceMeta.cap);
	for (let edge = 0; edge < ring.length; edge++) {
		const { outward, tangent } = section(tier, edge, topY);
		const start = atHeight(eaves[edge], topY + FASCIA);
		const end = atHeight(eaves[(edge + 1) % ring.length], topY + FASCIA);
		const width = start.distanceTo(end);
		// Metric in the roof plane: seams climb square to the eaves on every slope.
		const climb = peak.clone().sub(start);
		const along = climb.dot(tangent);
		const slant = climb.addScaledVector(tangent, -along).length();
		const lower = { position: xyz(start), uv: [0, 0] } as const;
		const upper = { position: xyz(end), uv: [width, 0] } as const;
		mesh.quad(
			[
				{ position: xyz(start.clone().setY(topY)), uv: [0, -FASCIA] },
				{ position: xyz(end.clone().setY(topY)), uv: [width, -FASCIA] },
				upper,
				lower
			],
			xyz(outward),
			SurfaceMeta.cap
		);
		const tip = { position: xyz(peak), uv: [along, slant] } as const;
		mesh.triangle([lower, upper, tip], xyz(outward), SurfaceMeta.cap);
	}
}

function truncate(tier: TierLattice): TierLattice {
	const { topY, bottomY } = tier.volume;
	const shoulder = tier.profile.find(({ ring }) => ring === tier.reference)?.y ?? bottomY;
	const target = ringMeanRadius(tier.reference) * TRUNCATE_RADIUS_RATIO;
	let low = shoulder;
	let high = topY;
	for (let i = 0; i < 16; i++) {
		const y = (low + high) / 2;
		if (ringMeanRadius(sampleProfileRing(tier.profile, y)) >= target) low = y;
		else high = y;
	}
	const ring = sampleProfileRing(tier.profile, low);
	const storeys = tier.storeys.filter((y) => y < low);
	if (storeys.length > 1 && low - storeys[storeys.length - 1] < MIN_TOP_STOREY) storeys.pop();
	return {
		...tier,
		volume: { ...tier.volume, topY: low, openTop: false },
		profile: [...tier.profile.filter(({ y }) => y < low), { y: low, ring }],
		storeys: [...storeys, low]
	};
}

/** Scales a convex deck, or the largest rectangle inside one wing of a concave deck. */
function fitCrownRing(ring: readonly Vec2[], scale: number): readonly Vec2[] | undefined {
	const outline = isConvex(ring) ? ring : largestRectangle(ring);
	if (!outline) return;
	const [cx, cz] = ringCentroid(outline);
	return outline.map(([x, z]) => [cx + (x - cx) * scale, cz + (z - cz) * scale]);
}

function isConvex(ring: readonly Vec2[]): boolean {
	return ring.every(
		(_, i) => turn(ring[i], ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]) <= 0
	);
}
