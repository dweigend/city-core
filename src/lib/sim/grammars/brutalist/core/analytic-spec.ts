/** Derives the upright hull and whole floor orders of an analytic Brutalist study. */

import type { Envelope } from '../../../envelope/envelope.ts';
import type { TierVolume } from '../../../envelope/envelope-volume.ts';
import type { Vec3 } from '../../../ports.ts';
import type { BrutalistParams } from '../brutalist-params.ts';
import { extractBrutalist } from '../brutalist-schema.ts';
import { foldBounds } from './brutalist-frame.ts';
import { planTiers } from './brutalist-tier.ts';

interface AnalyticBox {
	/** Hull center and full extents in world meters. */
	readonly center: Vec3;
	readonly size: Vec3;
	/** Elevation of the foundation in meters. */
	readonly bottomY: number;
	/** Authored coordinates before fitting the relief. */
	readonly design: BrutalistParams;
}

/** Whole orders between the base and crown, measured from the foundation. */
export interface OrderRows {
	/** Height of the grid center above the foundation, and of the building top above that center. */
	readonly center: number;
	readonly top: number;
	readonly count: number;
	readonly height: number;
	readonly floor: number;
}

/** Plane contact tolerance in meters. */
const CONTACT = 1e-4;

/** Checks the authored volume before deriving its relief, preserving the first fallback reason. */
export function analyticBox(envelope: Envelope): AnalyticBox | { readonly reason: string } {
	const { tiers } = envelope.volume;
	if (envelope.facade !== 'brutalist') return { reason: 'needs the Brutalist facade' };
	if (tiers.length !== 1) return { reason: 'needs a single tier' };
	const [tier] = tiers;
	if (tier.profile || tier.openTop || !isAxisBox(tier)) return { reason: 'needs an upright box' };
	if (tier.edgeRoles?.includes('party')) return { reason: 'has a party wall' };
	const { ring, bottomY, topY } = tier;
	const [west, east] = span(ring.map(([x]) => x));
	const [north, south] = span(ring.map(([, z]) => z));
	const size: Vec3 = [east - west, topY - bottomY, south - north];
	const center: Vec3 = [(west + east) / 2, (bottomY + topY) / 2, (north + south) / 2];
	return { center, size, bottomY, design: extractBrutalist(envelope.params) };
}

/** Stacks whole orders on the storey grid between the base and the crown. */
export function orderRows(envelope: Envelope, design: BrutalistParams): OrderRows | null {
	const [plan] = planTiers(envelope, design, 0);
	const { height, head, base, floor } = foldBounds(plan.tier, plan.design);
	const ground = base - floor >= -CONTACT ? base - floor : base;
	const start = design.base === 'battered' ? base : ground;
	const storeys = Math.floor((head - start) / floor + CONTACT);
	if (storeys < 1) return null;
	const order = Math.min(design.order, storeys);
	const count = Math.floor(storeys / order);
	const center = start + (count * order * floor) / 2;
	return { center, top: height - center, count, height: order * floor, floor };
}

function isAxisBox({ ring }: TierVolume): boolean {
	if (ring.length !== 4) return false;
	return ring.every(([x, z], i) => {
		const [nextX, nextZ] = ring[(i + 1) % 4];
		return Math.abs(nextX - x) < CONTACT !== Math.abs(nextZ - z) < CONTACT;
	});
}

function span(values: readonly number[]): readonly [number, number] {
	return [Math.min(...values), Math.max(...values)];
}
