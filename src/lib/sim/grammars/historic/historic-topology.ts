/** Fits symmetric bays, weighted stories and shared corner cuts to the root walls of an Envelope. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { Scope } from '../../envelope/envelope-scope.ts';
import { type CornerCuts, cornerCut } from '../facade/corner-profile.ts';
import { type HistoricParams, ramp } from './historic-params.ts';

/** One story band in wall-local meters. */
export interface Story {
	readonly index: number;
	readonly bottom: number;
	readonly top: number;
	/** Relative ornament weight (piano nobile > 1). */
	readonly emphasis: number;
}

/** One symmetric bay in wall-local meters. */
export interface Bay {
	/** Signed index from the central bay (`0`). */
	readonly key: number;
	readonly left: number;
	readonly right: number;
	readonly center: number;
	readonly width: number;
	/** Central bay of the primary street wall, carrying the entrance. */
	readonly portal: boolean;
	/** Width attenuation in [0, 1] for a newly emerging end bay. */
	readonly fit: number;
	/** Projecting oriel: depth in meters and its vertical extent. */
	readonly oriel: {
		readonly depth: number;
		readonly bottom: number;
		readonly top: number;
		readonly returns: readonly [number, number];
	};
	/** First and last story of the continuous recess, with depth in meters. */
	readonly order: { readonly first: number; readonly last: number; readonly depth: number };
}

/** One root wall with its layout; `start`/`end` are `null` at free or party corners. */
export interface Wall extends CornerCuts {
	readonly scope: Scope;
	readonly height: number;
	/** Plain margin at both ends in meters. */
	readonly margin: number;
	readonly floors: readonly Story[];
	readonly bays: readonly Bay[];
	/** Widest street wall of the base tier, carrying the portal. */
	readonly primary: boolean;
	/** Whether the wall reaches the volume top and receives the crown. */
	readonly crown: boolean;
	/** Blind wall shared with a neighbor (`edgeRole === 'party'`). */
	readonly party: boolean;
	/** Height of the arched corbel frieze below the cornice in meters. */
	readonly frieze: number;
	/** Local x interval relief stays within: a party neighbor closes that end at the wall edge. */
	readonly limits: readonly [number, number];
}

/**
 * Lays out every non-cap root wall of `envelope`.
 *
 * @param envelope - Source volume and walls.
 * @param params - Validated coordinates.
 * @returns One wall per root wall scope, in root order.
 */
export function historicWalls(envelope: Envelope, params: HistoricParams): Wall[] {
	const roots = envelope.roots.filter((root) => !root.context.isTierTop);
	const primary = primaryWall(roots);
	return roots.map((scope) => {
		const [width, height] = scope.size;
		const margin = Math.min(0.13 * width, 0.32 + 0.14 * params.banding);
		const frieze = Math.min(height * 0.04, 0.62 * friezeAmount(params) * params.detailLevel);
		const floors = stories(scope, params.hierarchy, frieze);
		const party = scope.context.edgeRole === 'party';
		const closedStart = partyNeighbor(scope, roots, 0);
		const closedEnd = partyNeighbor(scope, roots, 1);
		return {
			scope,
			width,
			height,
			margin,
			floors,
			bays: party ? [] : divideBays(width, margin, floors, scope === primary, params),
			start: closedStart ? null : cornerCut(scope, roots, 0),
			end: closedEnd ? null : cornerCut(scope, roots, 1),
			primary: scope === primary,
			crown: scope.y1 === envelope.volume.topY,
			party,
			frieze,
			limits: [closedStart ? 0 : -Infinity, closedEnd ? width : Infinity]
		};
	});
}

/** Resolves the widest base-tier street wall once, even on a concave frontage. */
function primaryWall(roots: readonly Scope[]): Scope | undefined {
	const base = roots.filter((root) => root.context.tier === 0);
	const streets = base.filter((root) => root.context.edgeRole === 'street');
	return [...(streets.length ? streets : base)].sort((a, b) => b.size[0] - a.size[0])[0];
}

/** Whether the wall meets a party wall at that end: no quoin wraps and no relief crosses it. */
function partyNeighbor(scope: Scope, roots: readonly Scope[], side: 0 | 1): boolean {
	const ring = scope.profile[0].ring;
	const neighbor = (scope.context.edgeIndex + 2 * side - 1 + ring.length) % ring.length;
	return roots.some(
		(root) =>
			root.profile === scope.profile &&
			root.context.edgeIndex === neighbor &&
			root.context.edgeRole === 'party'
	);
}

/** Lombard arcading appears on banded brick walls with a corbelled, not a classical, cornice. */
function friezeAmount(params: HistoricParams): number {
	return ramp(params.banding, 0.3, 0.8) * (1 - ramp(params.cornice, 0.3, 0.55));
}

function stories(scope: Scope, hierarchy: number, frieze: number): Story[] {
	const height = scope.size[1];
	const bottom = Math.min(height * 0.17, Math.max(scope.context.plinth, 0.24 + hierarchy * 0.98));
	const top = height - Math.min(height * 0.095, 0.56) - frieze;
	const count = Math.max(1, Math.round((height - 0.75) / scope.context.floorHeight));
	const weights = Array.from(
		{ length: count },
		(_, i) => 1 + hierarchy * (i === 0 ? 0.24 : 0) + hierarchy * (i === 1 ? 0.42 : 0)
	);
	const scale = (top - bottom) / weights.reduce((sum, value) => sum + value, 0);
	let cursor = bottom;
	return weights.map((weight, index) => {
		const start = cursor;
		cursor += weight * scale;
		const emphasis = 1 + hierarchy * (index === 1 ? 0.36 : 0.14 - 0.16 * Math.min(index, 4));
		return { index, bottom: start, top: cursor, emphasis };
	});
}

/** Symmetric bays around the wall center; end bays grow in smoothly as the wall widens. */
function divideBays(
	width: number,
	margin: number,
	floors: readonly Story[],
	primary: boolean,
	params: HistoricParams
): Bay[] {
	const usable = width - 2 * margin;
	const pairs = Math.max(0, (usable / params.bayWidth - 1) / 2);
	const outer = Math.ceil(pairs);
	const pitch = usable / Math.max(1, 2 * outer - 1 + 2 * ramp(pairs - outer + 1));
	const result: Bay[] = [];
	for (let key = -outer; key <= outer; key++) {
		const left = Math.max(margin, width / 2 + (key - 0.5) * pitch);
		const right = Math.min(width - margin, width / 2 + (key + 0.5) * pitch);
		if (right - left >= 0.001) result.push(bay(key, left, right, floors, pairs, primary, params));
	}
	return result;
}

function bay(
	key: number,
	left: number,
	right: number,
	floors: readonly Story[],
	pairs: number,
	primary: boolean,
	params: HistoricParams
): Bay {
	const width = right - left;
	const fit = ramp(width, 0.12, 1.8);
	const side =
		ramp(Math.abs(key), 1, 2) *
		ramp(params.projection, 0.45, 1) *
		(1 - ramp(pairs - Math.abs(key), 0.3, 1.3));
	const depth = fit * params.projection * (key === 0 ? 1.18 : side * 0.84);
	const bottom = floors[1]?.bottom ?? floors[0].top;
	const last = floors.length - 1;
	const top = floors[Math.max(1, last - 1)]?.top ?? bottom;
	const oriel = { depth, bottom, top, returns: [left, right] } as const;
	const order = { first: 1, last, depth: last > 1 ? params.orderSpan * 0.31 * fit : 0 };
	const center = (left + right) / 2;
	return { key, left, right, center, width, fit, portal: primary && key === 0, oriel, order };
}
