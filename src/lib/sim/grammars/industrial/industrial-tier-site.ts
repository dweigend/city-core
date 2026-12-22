/** One tier under construction: its lattice, design, member writer and exterior reservations. */

import type { FacadeLod } from '../facade/facade-types.ts';
import { IndustrialMembers } from './industrial-members.ts';
import type { IndustrialMeshWriter } from './industrial-mesh.ts';
import type { IndustrialParams } from './industrial-params.ts';
import {
	type PartyClearance,
	partyClearance,
	type RunJoints,
	WallEdge
} from './industrial-sections.ts';
import { edgeWidth, type Range, type TierLattice } from './industrial-topology.ts';

/** Design, writers and visibility of one facade build. */
export interface BuildContext {
	readonly params: IndustrialParams;
	readonly lod: FacadeLod;
	/** Detail tier of the build, see `detailTier()`. */
	readonly detail: number;
	readonly opaque: IndustrialMeshWriter;
	readonly glass: IndustrialMeshWriter;
	/** Whether clear panes reveal the inside of the shell. */
	readonly interior: boolean;
	/** Tiers that can cover a roof. Omitted for a crown, whose flat top carries no parapet. */
	readonly cover?: readonly TierLattice[];
}

/** Exterior reservation: world elevations and outward reach in meters. */
export interface SurfaceBand extends Readonly<Record<'bottom' | 'top' | 'near' | 'far', number>> {
	/** Edge fractions. Covers the whole edge when omitted. */
	readonly span?: Range;
}

/** Shared access of all component builders to one tier. Party edges are never available. */
export class TierSite {
	/** Edges that are no party walls, in ascending order. */
	readonly open: ReadonlySet<number>;
	readonly members: IndustrialMembers;
	readonly params: IndustrialParams;
	/** The lowest tier's first street edge under plinth-gate zoning, or -1. */
	readonly entrance: number;
	/** Exterior reservations per edge in order of allocation. */
	readonly bands: readonly SurfaceBand[][];
	private readonly landings = new Set<string>();

	/** Starts with every open edge free. A crown also respects the party walls of its `parent`. */
	constructor(
		readonly tier: TierLattice,
		readonly build: BuildContext,
		parent?: PartyClearance
	) {
		this.members = new IndustrialMembers(build, partyClearance(tier, parent));
		this.params = build.params;
		this.open = new Set(tier.edgeRoles.flatMap((role, edge) => (role === 'party' ? [] : [edge])));
		const gated = build.params.zoning === 'plinth-gate' && tier.volume.tierIndex === 0;
		this.entrance = gated ? tier.edgeRoles.indexOf('street') : -1;
		this.bands = tier.edgeRoles.map(() => []);
	}

	/** Horizontal section of one wall. */
	wall(edge: number, y: number): WallEdge {
		return new WallEdge(this.tier, edge, y);
	}

	/** Bays of an edge, merged evenly until each is at least `minBay` meters on `width` meters. */
	bays(edge: number, width = 1, minBay = 0): number {
		const reference = edgeWidth(this.tier.reference, edge);
		const bays = Math.max(1, Math.round(reference / this.params.bayWidth));
		for (let groups = bays; groups > 1; groups--) {
			if (bays % groups === 0 && width / groups >= minBay) return groups;
		}
		return 1;
	}

	/** Marks the bay where a shaft bridge lands, which becomes a door. */
	markLanding(edge: number, storey: number, bay: number): void {
		this.landings.add(`${edge}/${storey}/${bay}`);
	}

	/** Whether a shaft bridge lands on the bay. */
	isLanding(edge: number, storey: number, bay: number): boolean {
		return this.landings.has(`${edge}/${storey}/${bay}`);
	}

	/** Whether an open edge has no reservation that overlaps any candidate. */
	isFree(edge: number, ...bands: readonly SurfaceBand[]): boolean {
		const isTaken = (band: SurfaceBand) => this.bands[edge].some((other) => overlaps(band, other));
		return this.open.has(edge) && !bands.some(isTaken);
	}

	/** Atomically reserves all ranges of one component on an edge. */
	claim(edge: number, ...bands: readonly SurfaceBand[]): boolean {
		const free = this.isFree(edge, ...bands);
		if (free) this.bands[edge].push(...bands);
		return free;
	}

	/** Claims the first level that reaches at least half as many edges as the freest one. */
	claimRun(levels: readonly number[], bandAt: (y: number) => SurfaceBand, minWidth = 0.6) {
		const runs = levels.map((y) => {
			const fits = (edge: number) =>
				this.wall(edge, y).width >= minWidth && this.isFree(edge, bandAt(y));
			return { y, edges: new Set([...this.open].filter(fits)) };
		});
		const most = Math.max(0, ...runs.map(({ edges }) => edges.size));
		const run = runs.find(({ edges }) => edges.size > 0 && edges.size >= most / 2);
		if (run) for (const edge of run.edges) this.claim(edge, bandAt(run.y));
		return run;
	}

	/** Sorts internal storey boundaries by distance from the requested share of the height. */
	preferredLevels(share: number): number[] {
		const levels = this.tier.storeys.slice(1, -1);
		const target = share * Math.max(0, levels.length - 1);
		const distances = new Map(levels.map((y, i) => [y, Math.abs(i - target)]));
		return levels.sort((a, b) => (distances.get(a) ?? 0) - (distances.get(b) ?? 0));
	}

	/** Mitres `connected` edges, ends flush on a party line and `margin` meters before others. */
	joints(wall: WallEdge, connected: ReadonlySet<number>, margin: number, front: number): RunJoints {
		const joint = (neighbor: number, corner: 0 | 1) => {
			if (connected.has(neighbor)) return 'mitre';
			const party = !this.open.has(neighbor);
			return party && this.members.fits([wall.point(corner, front)]) ? 0 : margin;
		};
		return [joint(wall.previous, 0), joint(wall.next, 1)];
	}
}

/** Whether two lateral intervals share wall width. An omitted interval covers the whole edge. */
export function spansOverlap(first?: Range, second?: Range): boolean {
	return !first || !second || (first[0] < second[1] && second[0] < first[1]);
}

function overlaps(first: SurfaceBand, second: SurfaceBand): boolean {
	const elevation = first.bottom < second.top && second.bottom < first.top;
	const reach = first.near < second.far && second.near < first.far;
	return elevation && reach && spansOverlap(first.span, second.span);
}
