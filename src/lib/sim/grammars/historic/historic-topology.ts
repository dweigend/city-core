/** Fits symmetric bays, weighted stories and shared corner cuts to the root walls of an Envelope. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { Scope } from '../../envelope/envelope-scope.ts';
import { type CornerCuts, cornerCut } from '../facade/corner-profile.ts';
import type { Surface } from '../facade/surface-frame.ts';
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
	readonly oriel: { readonly depth: number; readonly bottom: number; readonly top: number };
	/** Depth of the continuous giant-order recess in meters. */
	readonly orderDepth: number;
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
	/** Street wall with full relief; side and court walls get a flatter version. */
	readonly street: boolean;
	/** Blind wall shared with a neighbor. */
	readonly party: boolean;
	/** Height of the arched corbel frieze below the cornice in meters. */
	readonly frieze: number;
	/** Local x interval relief stays within: a party neighbor closes that end at the wall edge. */
	readonly limits: readonly [number, number];
}

/** One wall with its opaque and glazing surfaces and the validated coordinates. */
export interface WallSite {
	readonly solid: Surface;
	readonly glass: Surface;
	readonly wall: Wall;
	readonly params: Readonly<HistoricParams>;
}

/** Lays out every non-cap root wall of `envelope` in root order. */
export function historicWalls(envelope: Envelope, params: Readonly<HistoricParams>): Wall[] {
	const roots = envelope.roots.filter((root) => !root.context.isTierTop);
	const widest = primaryWall(roots);
	return roots.map((scope) => {
		const [width, height] = scope.size;
		const margin = Math.min(0.13 * width, 0.32 + 0.14 * params.banding);
		// Lombard arcading suits banded brick walls with a corbelled, not a classical, cornice.
		const arcading = ramp(params.banding, 0.3, 0.8) * (1 - ramp(params.cornice, 0.3, 0.55));
		const frieze = Math.min(height * 0.04, 0.62 * arcading * params.detailLevel);
		const floors = stories(scope, params.hierarchy, frieze);
		const party = scope.context.edgeRole === 'party';
		const primary = scope === widest;
		const closedStart = partyNeighbor(scope, roots, 0);
		const closedEnd = partyNeighbor(scope, roots, 1);
		return {
			scope,
			width,
			height,
			margin,
			floors,
			bays: party ? [] : divideBays(width, margin, floors, primary, params),
			start: closedStart ? null : cornerCut(scope, roots, 0),
			end: closedEnd ? null : cornerCut(scope, roots, 1),
			primary,
			crown: scope.y1 === envelope.volume.topY,
			street: scope.context.edgeRole === 'street',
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
function partyNeighbor({ profile, context }: Scope, roots: readonly Scope[], side: 0 | 1): boolean {
	const count = profile[0].ring.length;
	const edge = (context.edgeIndex + 2 * side - 1 + count) % count;
	const wall = roots.find((root) => root.context.edgeIndex === edge && root.profile === profile);
	return wall?.context.edgeRole === 'party';
}

function stories({ size, context }: Scope, hierarchy: number, frieze: number): Story[] {
	const height = size[1];
	const bottom = Math.min(height * 0.17, Math.max(context.plinth, 0.24 + hierarchy * 0.98));
	const top = height - Math.min(height * 0.095, 0.56) - frieze;
	const count = Math.max(1, Math.round((height - 0.75) / context.floorHeight));
	const weights = Array.from({ length: count }, () => 1);
	weights[0] = 1 + hierarchy * 0.24;
	if (count > 1) weights[1] = 1 + hierarchy * 0.42;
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
	wallWidth: number,
	margin: number,
	floors: readonly Story[],
	primary: boolean,
	params: Readonly<HistoricParams>
): Bay[] {
	const usable = wallWidth - 2 * margin;
	const pairs = Math.max(0, (usable / params.bayWidth - 1) / 2);
	const outer = Math.ceil(pairs);
	const pitch = usable / Math.max(1, 2 * outer - 1 + 2 * ramp(pairs - outer + 1));
	const last = floors.length - 1;
	const bottom = floors[1]?.bottom ?? floors[0].top;
	const top = floors[Math.max(1, last - 1)]?.top ?? bottom;
	const result: Bay[] = [];
	for (let key = -outer; key <= outer; key++) {
		const left = Math.max(margin, wallWidth / 2 + (key - 0.5) * pitch);
		const right = Math.min(wallWidth - margin, wallWidth / 2 + (key + 0.5) * pitch);
		const width = right - left;
		if (width < 0.001) continue;
		const fit = ramp(width, 0.12, 1.8);
		const projection = key === 0 ? 1.18 : pavilion(Math.abs(key), pairs, params) * 0.84;
		const oriel = { depth: fit * params.projection * projection, bottom, top };
		const orderDepth = last > 1 ? params.orderSpan * 0.31 * fit : 0;
		const center = (left + right) / 2;
		const portal = primary && key === 0;
		result.push({ key, left, right, center, width, fit, portal, oriel, orderDepth });
	}
	return result;
}

/** Weight of the side pavilions that project near both ends of a wide wall. */
function pavilion(distance: number, pairs: number, params: Readonly<HistoricParams>): number {
	const end = 1 - ramp(pairs - distance, 0.3, 1.3);
	return ramp(distance, 1, 2) * ramp(params.projection, 0.45, 1) * end;
}
