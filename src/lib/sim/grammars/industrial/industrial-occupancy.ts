/** Exclusive reservations on tier surface sectors and their bay cells. */

import type { BuildingLattice } from './industrial-topology.ts';

/** Tracks blocked edge sectors and opening claims across a multi-tier building. */
export class SurfaceOccupancy {
	private readonly party = new Set<string>();
	private readonly openings = new Set<string>();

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

	/** Reserves one exposed opening cell if its tier edge and bay are available. */
	claimOpening(tier: number, edge: number, storey: number, bay: number): boolean {
		const key = `${tier}/${edge}/${storey}/${bay}`;
		if (this.isParty(tier, edge) || this.openings.has(key)) return false;
		this.openings.add(key);
		return true;
	}
}
