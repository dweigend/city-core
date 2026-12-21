/** Fits a child-lattice roof monitor or lantern to the highest available tier. */

import { Earcut } from 'three/src/extras/Earcut.js';
import { ringCentroid, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import { sampleProfileRing } from '../../envelope/volume-profile.ts';
import type { Vec2 } from '../../ports.ts';
import type { FacadeLod } from '../facade/facade-types.ts';
import type { IndustrialMeshWriter } from './industrial-mesh.ts';
import type { IndustrialParams } from './industrial-params.ts';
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
	const bottomY = top.volume.topY;
	const maxHeight = lantern ? LANTERN_MAX_HEIGHT : MONITOR_MAX_HEIGHT;
	const height = Math.min(maxHeight, radius * CROWN_HEIGHT_RATIO);
	const topY = bottomY + height;
	const clearance = partyClearance(tier);
	const apex = lantern ? topY + ringMeanRadius(ring) * LANTERN_CAP_RATIO : undefined;
	if (!ring.every((point) => clearance(atHeight(point, bottomY)))) return { body: lattice };
	if (apex !== undefined && !clearance(atHeight(ringCentroid(ring), apex)))
		return { body: lattice };
	// Single-storey drum: pass drum height as storey span so it forms one continuous clerestory band.
	const volume = {
		key: `${tier.volume.key}/crown`,
		tierIndex: lattice.tiers.length,
		ring,
		bottomY,
		topY,
		isTerrace: false,
		openTop: lantern
	};
	return {
		body: { tiers: lattice.tiers.map((item) => (item === tier ? top : item)) },
		drum: buildTier(volume, height, lod),
		apex,
		clearance
	};
}

/** Builds the lantern's connected conical roof directly on its drum rim. */
export function emitCrownCap(mesh: IndustrialMeshWriter, tier: TierLattice, apex: number): void {
	const { ring, topY } = tier.volume;
	const peak = atHeight(ringCentroid(ring), apex);
	for (let edge = 0; edge < ring.length; edge++) {
		const wall = section(tier, edge, topY);
		// Metric in the roof plane: seams climb square to the eaves on every slope.
		const climb = peak.clone().sub(wall.point(0));
		const along = climb.dot(wall.tangent);
		const slant = climb.addScaledVector(wall.tangent, -along).length();
		mesh.triangle(
			[
				{ position: xyz(wall.point(0)), uv: [0, 0] },
				{ position: xyz(wall.point(1)), uv: [wall.width, 0] },
				{ position: xyz(peak), uv: [along, slant] }
			],
			xyz(wall.outward),
			SurfaceMeta.roof
		);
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

function fitCrownRing(ring: readonly Vec2[], scale: number): readonly Vec2[] {
	const outline = isConvex(ring) ? ring : largestTriangle(ring);
	const [cx, cz] = ringCentroid(outline);
	return outline.map(([x, z]) => [cx + (x - cx) * scale, cz + (z - cz) * scale]);
}

function isConvex(ring: readonly Vec2[]): boolean {
	return ring.every(
		(_, i) => turn(ring[i], ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]) <= 0
	);
}

function largestTriangle(ring: readonly Vec2[]): readonly Vec2[] {
	const indices = Earcut.triangulate(ring.flat());
	let best = ring.slice(0, 3);
	let area = 0;
	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = [ring[indices[i]], ring[indices[i + 1]], ring[indices[i + 2]]];
		const next = turn(a, b, c);
		if (Math.abs(next) <= area) continue;
		best = next < 0 ? [a, b, c] : [a, c, b];
		area = Math.abs(next);
	}
	return best;
}
