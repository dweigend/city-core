/** Exclusive reservations on tier surface sectors and their bay cells. */

import type { BuildingLattice } from './industrial-topology.ts';

/** Lateral interval of a wall edge in edge fractions. */
export type EdgeSpan = readonly [left: number, right: number];

/** Exterior reservation in elevation and outward reach in meters. */
export interface SurfaceBand {
	/** World elevations of the lower and upper limits in meters. */
	readonly bottom: number;
	readonly top: number;
	/** Inner and outer distances from the wall in meters. */
	readonly near: number;
	readonly far: number;
	/** Edge fractions covered by the reservation. The whole edge when omitted. */
	readonly span?: EdgeSpan;
}

/** Tracks blocked edge sectors and bridge landings across a multi-tier building. */
export class SurfaceOccupancy {
	private readonly party = new Set<string>();
	private readonly bands = new Map<string, SurfaceBand[]>();
	private readonly landings = new Set<string>();

	/** Reserves every party edge sector through the full height of its tier. */
	constructor(lattice: BuildingLattice) {
		for (const { volume, edgeRoles } of lattice.tiers) {
			edgeRoles.forEach((role, edge) => {
				if (role === 'party') this.party.add(`${volume.tierIndex}/${edge}`);
			});
		}
	}

	/** Whether the edge sector is reserved as a continuous blank wall. */
	isParty(tier: number, edge: number): boolean {
		return this.party.has(`${tier}/${edge}`);
	}

	/** Marks the cell where a shaft bridge lands, which becomes a door. */
	markLanding(tier: number, edge: number, storey: number, bay: number): void {
		this.landings.add(`${tier}/${edge}/${storey}/${bay}`);
	}

	/** Whether a shaft bridge lands on the cell. */
	isLanding(tier: number, edge: number, storey: number, bay: number): boolean {
		return this.landings.has(`${tier}/${edge}/${storey}/${bay}`);
	}

	/** Returns exterior reservations in order of allocation. */
	bandsOn(tier: number, edge: number): readonly SurfaceBand[] {
		return this.bands.get(`${tier}/${edge}`) ?? [];
	}

	/** Whether a candidate is free of party walls and overlapping exterior reservations. */
	isFree(tier: number, edge: number, band: SurfaceBand): boolean {
		return (
			!this.isParty(tier, edge) && this.bandsOn(tier, edge).every((other) => !overlaps(other, band))
		);
	}

	/** Atomically reserves all depth and elevation ranges for one component on an edge. */
	claimBands(tier: number, edge: number, bands: readonly SurfaceBand[]): boolean {
		if (this.isParty(tier, edge)) return false;
		const key = `${tier}/${edge}`;
		const claimed = [...this.bandsOn(tier, edge)];
		for (const band of bands) {
			if (claimed.some((other) => overlaps(other, band))) return false;
			claimed.push(band);
		}
		this.bands.set(key, claimed);
		return true;
	}
}

/** Whether two lateral intervals share wall width. An omitted interval covers the whole edge. */
export function spansOverlap(first?: EdgeSpan, second?: EdgeSpan): boolean {
	return !first || !second || (first[0] < second[1] && second[0] < first[1]);
}

function overlaps(first: SurfaceBand, second: SurfaceBand): boolean {
	return (
		spansOverlap(first.span, second.span) &&
		first.bottom < second.top &&
		second.bottom < first.top &&
		first.near < second.far &&
		second.near < first.far
	);
}
