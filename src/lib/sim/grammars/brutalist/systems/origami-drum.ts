/**
 * Buckles a drum into Yoshimura rings: polygons inscribed in its circle, alternately turned by half a
 * pitch and joined by flat triangles.
 */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import {
	type FoldBounds,
	foldBounds,
	type SurfacePoint,
	wallPoint
} from '../core/brutalist-frame.ts';
import { DOWN, PLINTH, UP, WALL } from '../core/brutalist-patch.ts';
import { type BrutalistTier, hasRecessedFoot, type TierDesign } from '../core/brutalist-tier.ts';
import {
	type BrutalistStreams,
	brutalistStreams,
	finishBrutalist
} from '../core/brutalist-writer.ts';
import { type DrumFrame, drumBand, drumCaps } from '../core/drum-shell.ts';
import { glazingStyle } from '../core/glazing-seat.ts';
import { type FacetGlazing, writeFacetWindow } from './origami-facet.ts';

/** Smallest number of polygon corners. */
const MIN_FACETS = 6;
/** Largest fold depth as a share of the radius. */
const RADIUS_DEPTH = 0.25;
/** Fewest stations on the round base and crown per LOD. */
const CIRCLE = [64, 40, 16] as const;
/** Crease rows skipped to fit the budget, from the authored half storeys down. */
const STRIDES = [1, 2, 3, 4, 6, 8, 12] as const;
/** Vertices and triangles of a glazed facet per LOD, and of the base, crown and roof cores. */
const FACET_COST = [
	[150, 90],
	[50, 26],
	[3, 1]
] as const;
const SHELL_COST = [700, 520] as const;

/** Polygon lattice: ring corners lie on every second half pitch of the circle. */
interface Lattice {
	readonly frame: DrumFrame;
	readonly facets: number;
	/** Circle stations in half a facet and around the drum. */
	readonly half: number;
	readonly count: number;
	/** Elevations of the turned rings from the base up, in meters. */
	readonly rings: readonly number[];
}

/** Builds the buckled drum; downward-facing facets shelter the glass. */
export function buildOrigamiDrum(
	tier: BrutalistTier,
	frame: DrumFrame,
	design: TierDesign,
	lod: FacadeLod
): FacadeMesh {
	const bounds = foldBounds(tier, design);
	const lattice = drumLattice(frame, bounds, design, lod);
	const { facets, rings } = lattice;
	const bays = Math.max(1, Math.round(frame.width / design.bay));
	const pitch = frame.width / bays;
	const windows = lod === 2 ? 0 : facets * (rings.length - 1);
	const streams = brutalistStreams(tier, 4096 + windows * 64, windows * 16);
	const ground = drumPlinth(streams, lattice, bounds, design);
	const glazing: FacetGlazing = {
		glass: glazingStyle(pitch, hashSeed(tier.seed, 'origami-drum', frame.key)),
		open: Math.min(0.8, 1.5 * (1 - design.solid)),
		mullion: design.bay / 2,
		detail: lod,
		floor: bounds.floor,
		datum: bounds.datum
	};
	for (let i = 1; i < rings.length; i++) ringFacets(streams, lattice, i, glazing);
	const crown = drumCrown(streams, lattice, bounds.head);
	drumCaps(streams.opaque, frame, bounds, ground, crown, 0, design);
	const floors = Math.floor(bounds.height / bounds.floor);
	return finishBrutalist(streams, { walls: 1, bays, floors, openings: windows });
}

/** Picks the polygon whose sagitta gives the authored depth, and the rows that fit the budget. */
function drumLattice(
	frame: DrumFrame,
	{ base, head, floor }: FoldBounds,
	{ bay, depth, order, limits }: TierDesign,
	lod: FacadeLod
): Lattice {
	const { radius } = frame.circle;
	const sagitta = Math.min(depth / radius, RADIUS_DEPTH);
	const widest = Math.max(MIN_FACETS, Math.floor(frame.width / bay));
	const ideal = Math.round(Math.PI / Math.acos(1 - sagitta));
	const facets = Math.max(MIN_FACETS, Math.min(widest, ideal));
	const half = Math.ceil(CIRCLE[lod] / (2 * facets));
	const count = 2 * half * facets;
	const rowsAt = (rise: number) => Math.max(0, Math.floor((head - base) / rise - 0.4));
	const rise = (order * floor) / 2;
	const fits = (stride: number) =>
		limits.every((limit, i) => {
			const cells = facets * rowsAt(rise * stride);
			const plain = (i === 0 ? 3 : 1) * cells;
			const round = (i === 0 ? 32 : 16) * count;
			return SHELL_COST[i] + round + plain + FACET_COST[lod][i] * cells <= limit;
		});
	const step = rise * (STRIDES.find(fits) ?? STRIDES[STRIDES.length - 1]);
	const rings = Array.from({ length: rowsAt(step) + 1 }, (_, i) => base + i * step);
	return { frame, facets, half, count, rings };
}

/** Circle stations at both ends of the lower edge of facet `j`; odd rings are turned. */
function facetEdge({ half }: Lattice, j: number, ring: number): [left: number, right: number] {
	const left = (2 * j + (ring % 2)) * half;
	return [left, left + 2 * half];
}

/** Corner on the circle; a facet across the seam keeps its running finish coordinate. */
function corner({ frame, count }: Lattice, station: number, y: number): SurfacePoint {
	const { point } = wallPoint(frame, (frame.width * (station % count)) / count, y);
	return { point, u: (frame.width * station) / count };
}

function circleRow(lattice: Lattice, y: number, inset = 0): SurfacePoint[] {
	const { frame, count } = lattice;
	return Array.from({ length: count + 1 }, (_, i) =>
		wallPoint(frame, (frame.width * i) / count, y, inset)
	);
}

/** Joins two rings with pairs of triangles; the one that leans outward holds a window. */
function ringFacets(
	streams: BrutalistStreams,
	lattice: Lattice,
	ring: number,
	glazing: FacetGlazing
): void {
	const { facets, half, rings, frame } = lattice;
	const low = rings[ring - 1];
	const high = rings[ring];
	for (let j = 0; j < facets; j++) {
		const [left, right] = facetEdge(lattice, j, ring - 1);
		const apex = corner(lattice, left + half, high);
		const start = corner(lattice, left, low);
		const end = corner(lattice, right, low);
		if (glazing.detail === 2)
			streams.opaque.strip([start, end, apex], {
				...WALL,
				pitch: glazing.glass.pitch,
				key: frame.width
			});
		else writeFacetWindow(streams, frame, [start, end, apex], glazing);
		streams.opaque.strip([end, corner(lattice, right + half, high), apex], WALL);
	}
}

/** Closes the segment between the circle and one polygon edge. */
function ledge(
	{ opaque }: BrutalistStreams,
	lattice: Lattice,
	left: number,
	y: number,
	upward: boolean
): void {
	const arc = Array.from({ length: 2 * lattice.half + 1 }, (_, i) => corner(lattice, left + i, y));
	const fan = arc.slice(2).map((_, i) => (upward ? [0, i + 1, i + 2] : [0, i + 2, i + 1]));
	opaque.face(arc, fan, upward ? UP : DOWN, WALL);
}

/** Grounds the drum on a round plinth up to the first polygon and returns its lowest row. */
function drumPlinth(
	streams: BrutalistStreams,
	lattice: Lattice,
	{ base: height }: FoldBounds,
	{ base }: TierDesign
): SurfacePoint[] {
	const finish = base === 'flush' ? WALL : PLINTH;
	const ground = circleRow(lattice, 0, hasRecessedFoot(base) ? 0.08 : 0);
	const foot = circleRow(lattice, height * 0.3, base === 'battered' ? 0.25 : 0);
	const top = circleRow(lattice, height);
	drumBand(streams.opaque, lattice.frame, ground, foot, finish);
	drumBand(streams.opaque, lattice.frame, foot, top, finish);
	for (let j = 0; j < lattice.facets; j++)
		ledge(streams, lattice, facetEdge(lattice, j, 0)[0], height, true);
	return ground;
}

/** Connects the final Yoshimura ring to the circular parapet. */
function drumCrown(streams: BrutalistStreams, lattice: Lattice, head: number): SurfacePoint[] {
	const { rings, facets } = lattice;
	const top = rings.length - 1;
	const crown = circleRow(lattice, head);
	for (let j = 0; j < facets; j++) {
		const [left, right] = facetEdge(lattice, j, top);
		const corners = [left, right].map((station) => corner(lattice, station, rings[top]));
		const upper = [right, left].map((station) => corner(lattice, station, head));
		streams.opaque.strip([...corners, ...upper], WALL);
		ledge(streams, lattice, left, head, false);
	}
	return crown;
}
