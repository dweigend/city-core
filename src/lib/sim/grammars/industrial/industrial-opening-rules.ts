/** Opening proportions per family and the bays or storeys where a zoning departs from them. */

import type { EdgeSpan } from './industrial-occupancy.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { bayCount, edgeWidth, type TierLattice } from './industrial-topology.ts';

/** Authored opening family. */
export type OpeningFamily = IndustrialParams['openings'];

/** Proportions of one opening inside its bay and storey. */
export interface OpeningRule {
	readonly shape: 'rect' | 'round' | 'arch';
	/** Share of the bay width, up to `maxWidth` meters. */
	readonly ratio: number;
	readonly maxWidth: number;
	/** Storey fractions of both ends. */
	readonly sill: number;
	readonly head: number;
}

/** Position of one bay on its wall: bay index and count, storey index and count. */
export interface BayCell {
	readonly bay: number;
	readonly bays: number;
	readonly storey: number;
	readonly storeys: number;
}

/** Widest opening of a family without its own limit in meters. */
const UNLIMITED = 100;

/** Window proportions shared by the cut openings and the distant wall pattern. */
export const OPENING_RULES: Readonly<Record<OpeningFamily, OpeningRule>> = Object.freeze({
	'industrial-grid': rule('rect', [0.68, 3], [0.24, 0.83]),
	'curtain-ribbon': rule('rect', [0.88, UNLIMITED], [0.19, 0.9]),
	'vertical-slots': rule('rect', [0.34, 1.15], [0.14, 0.9]),
	'oculus-band': rule('round', [0.72, 2.4], [0.16, 0.88]),
	'fanlight-arcade': rule('arch', [0.68, 2.8], [0.17, 0.9]),
	'clerestory-strip': rule('rect', [0.84, UNLIMITED], [0.56, 0.9]),
	'blind-bunker': rule('rect', [0, 0], [0.24, 0.82])
});
/** Loading gate on the ground floor. */
export const GATE_RULE = rule('rect', [0.72, 3.3], [0, 0.82]);
/** Door onto a shaft bridge. */
export const LANDING_RULE = rule('rect', [0.5, 1.1], [0, 0.6]);
/** Lowest sill of windows above a plinth as a storey fraction. */
export const PLINTH_SILL = 0.35;

/** Family that replaces the authored one in the exceptional cells of a zoning. */
export const ZONE_FAMILY: Readonly<Partial<Record<IndustrialParams['zoning'], OpeningFamily>>> =
	Object.freeze({
		'grouped-bays': 'blind-bunker',
		'attic-crown': 'oculus-band',
		'stair-core': 'vertical-slots'
	});

/** Opening family of one cell after zoning. */
export function familyAt(cell: BayCell, { zoning, openings }: IndustrialParams): OpeningFamily {
	const { bay, bays, storey, storeys } = cell;
	const mirrored = Math.min(bay, bays - 1 - bay);
	const exceptional =
		(zoning === 'grouped-bays' && bays > 2 && mirrored % 3 === 2) ||
		(zoning === 'attic-crown' && storey === storeys - 1) ||
		(zoning === 'stair-core' && isCentral(bay, bays));
	return (exceptional && ZONE_FAMILY[zoning]) || openings;
}

/** The middle bay, or the middle pair on even counts, so zoning stays mirror-symmetric. */
export function isCentral(bay: number, bays: number): boolean {
	return Math.abs(2 * bay + 1 - bays) <= 1;
}

/** The lowest tier's first street edge under plinth-gate zoning, or -1. */
export function entranceEdge(
	{ volume, edgeRoles }: TierLattice,
	{ zoning }: IndustrialParams
): number {
	return zoning === 'plinth-gate' && volume.tierIndex === 0 ? edgeRoles.indexOf('street') : -1;
}

/** Central bay fractions of the gate on one edge, or undefined on edges without a gate. */
export function entranceSpan(
	tier: TierLattice,
	edge: number,
	params: IndustrialParams
): EdgeSpan | undefined {
	if (edge !== entranceEdge(tier, params)) return;
	const bays = bayCount(edgeWidth(tier.reference, edge), params.bayWidth);
	const half = bays % 2 ? 0.5 / bays : 1 / bays;
	return [0.5 - half, 0.5 + half];
}

function rule(
	shape: OpeningRule['shape'],
	[ratio, maxWidth]: readonly [number, number],
	[sill, head]: readonly [number, number]
): OpeningRule {
	return Object.freeze({ shape, ratio, maxWidth, sill, head });
}
