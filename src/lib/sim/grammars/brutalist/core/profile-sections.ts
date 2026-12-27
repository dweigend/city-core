/** Samples mitred horizontal sections and the bay relief of a tapered Brutalist tier. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { edgeNormal, ringCentroid, ringMeanRadius } from '../../../envelope/ring-mitre.ts';
import {
	type ProfileStation,
	sampleProfileRing,
	tierProfile,
	widestProfileRing
} from '../../../envelope/volume-profile.ts';
import type { Vec2 } from '../../../ports.ts';
import type { SurfacePoint } from './brutalist-frame.ts';
import { mitre } from './brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';
import type { ProfileDetail, ProfileRow } from './profile-rows.ts';

/** Station across one side; the cell it starts is glazed only where the system opens it. */
interface SideStation {
	/** Fraction of the side in [0, 1]. */
	readonly at: number;
	/** 0 on a ridge, 1 in a valley, or a phase that alternates per storey for ruled bays. */
	readonly fold: number;
	readonly open: boolean;
}

/** Folds of a system across one bay. */
interface BayFolds {
	/** Stations of one bay; the first one also sets the fold of the even facets of a round tier. */
	readonly bay: readonly SideStation[];
	/** Largest depth as shares of the authored depth and of the bay; flat when omitted. */
	readonly reach?: readonly [depth: number, pitch: number];
	/** Whether the phases swap from storey to storey. */
	readonly ruled?: boolean;
}

/** Sides, bays and relief shared by all sections of one tier. */
export interface ProfileChart {
	readonly stations: readonly ProfileStation[];
	/** Indices of the ring vertices retained at this detail. */
	readonly corners: readonly number[];
	readonly party: readonly boolean[];
	readonly bays: readonly number[];
	readonly sides: readonly (readonly SideStation[])[];
	/** Whether the sides approximate a curve, so that relief and bays run across them. */
	readonly round: boolean;
	readonly design: TierDesign;
	readonly folds: BayFolds;
}

/** Points of one course, side by side; neighbors share their corner exactly. */
export type Section = readonly (readonly SurfacePoint[])[];

const POLE_RADIUS = 0.05;
const MIN_ROUND_SIDES = 12;
const MIN_SIDES = 6;
const MAX_BAYS = 24;
/** Largest inset as a share of the local inscribed radius. */
const CLEAR_SHARE = 0.18;

/** Fits bays and relief stations to the widest section. */
export function profileChart(
	{ volume, walls }: BrutalistTier,
	design: TierDesign,
	{ lod, coarse }: ProfileDetail
): ProfileChart {
	const stations = tierProfile(volume);
	const widest = widestProfileRing(stations);
	const round = volume.profile !== undefined && widest.length >= MIN_ROUND_SIDES;
	const stride = round ? Math.min(coarse, Math.floor(widest.length / MIN_SIDES)) : 1;
	const corners = widest.map((_, i) => i).filter((i) => i % stride === 0);
	const blind = new Set(
		walls
			.filter(({ context }) => context.edgeRole === 'party')
			.map(({ context }) => context.edgeIndex)
	);
	const party = corners.map((i) => blind.has(i));
	const bays = corners.map((corner, i) => {
		const [x, z] = widest[corner];
		const [nextX, nextZ] = widest[corners[(i + 1) % corners.length]];
		const count = Math.round(Math.hypot(nextX - x, nextZ - z) / (design.bay * coarse));
		return Math.max(1, Math.min(MAX_BAYS, count));
	});
	const folds = bayFolds(design);
	const sides = corners.map((_, i) => {
		if (party[i] || lod === 2) return sideStations(1, [{ at: 0, fold: 0, open: !party[i] }]);
		return round ? roundSide(folds, i) : sideStations(bays[i], folds.bay);
	});
	return { stations, corners, party, bays, sides, round, design, folds };
}

/** Samples one course; the section may be lowered to `y` to form a deck inside the parapet. */
export function profileSection(
	chart: ProfileChart,
	row: ProfileRow,
	inner = false,
	y = row.y
): Section {
	const { corners, sides, party } = chart;
	const full = sampleProfileRing(chart.stations, row.y);
	const ring = corners.map((i) => full[i]);
	if (ringMeanRadius(ring) < POLE_RADIUS) return poleSection(chart, ring, y);
	const clear = CLEAR_SHARE * inscribedRadius(ring);
	const points = ring.map((_, i) => {
		const fold = chart.round ? foldAt(chart, sides[i][0].fold, row, chart.design.bay) : 0;
		const inset = Math.min(clear, row.inset + fold);
		const before = party[(i + ring.length - 1) % ring.length];
		return corner(ring, i, y, party[i] && !inner ? 0 : inset, before && !inner ? 0 : inset);
	});
	return sides.map((side, i) => {
		const width = edge(ring, i).length();
		const start = chart.round ? i * width : 0;
		const pitch = chart.round ? chart.design.bay : width / chart.bays[i];
		const next = points[(i + 1) % points.length];
		const [x, z] = edgeNormal(ring, i);
		return side.map((station, j) => {
			const u = start + station.at * width;
			if (j === 0) return { point: points[i], u };
			if (j === side.length - 1) return { point: next, u };
			const depth = Math.min(clear, foldAt(chart, station.fold, row, pitch));
			const point = points[i].clone().lerp(next, station.at);
			return { point: point.set(point.x - x * depth, y, point.z - z * depth), u };
		});
	});
}

/** Radius of the largest circle around the centroid, or zero where a concave ring excludes it. */
export function inscribedRadius(ring: readonly Vec2[]): number {
	const [x, z] = ringCentroid(ring);
	const distances = ring.map((point, i) => {
		const normal = edgeNormal(ring, i);
		return (point[0] - x) * normal[0] + (point[1] - z) * normal[1];
	});
	return Math.max(0, Math.min(...distances));
}

function poleSection({ sides }: ProfileChart, ring: readonly Vec2[], y: number): Section {
	const [x, z] = ringCentroid(ring);
	const point = new Vector3(x, y, z);
	return sides.map((side) => side.map(() => ({ point, u: 0 })));
}

function edge(ring: readonly Vec2[], i: number): Vector3 {
	const [x, z] = ring[i];
	const [nextX, nextZ] = ring[(i + 1) % ring.length];
	return new Vector3(nextX - x, 0, nextZ - z);
}

/** Mitres the corner at the start of side `i` between its own inset and the previous one. */
function corner(ring: readonly Vec2[], i: number, y: number, own: number, other: number): Vector3 {
	const along = edge(ring, i).normalize();
	const before = edge(ring, (i + ring.length - 1) % ring.length).normalize();
	const turn = { sin: before.z * along.x - before.x * along.z, cos: before.dot(along) };
	const { back, depth } = mitre(turn, own, other);
	const [x, z] = edgeNormal(ring, i);
	const [startX, startZ] = ring[i];
	return new Vector3(startX + along.x * back - x * depth, y, startZ + along.z * back - z * depth);
}

/** Depth of the pleated or doubly ruled relief at one station, fitted to the narrowing bay. */
function foldAt(chart: ProfileChart, fold: number, row: ProfileRow, pitch: number): number {
	const { reach, ruled } = chart.folds;
	if (!row.relief || !reach || fold === 0) return 0;
	if (ruled && (fold + row.level) % 2 !== 0) return 0;
	return Math.min(chart.design.depth * reach[0], pitch * reach[1]);
}

/** Chooses the folds of a system once for the whole tier. */
function bayFolds({ system }: TierDesign): BayFolds {
	if (system === 'pleat') {
		const bay = [
			{ at: 0, fold: 0, open: false },
			{ at: 0.27, fold: 1, open: true },
			{ at: 0.73, fold: 1, open: false }
		];
		return { bay, reach: [0.6, 0.19] };
	}
	if (system === 'hypar') {
		const bay = [
			{ at: 0, fold: 1, open: true },
			{ at: 0.5, fold: 2, open: true }
		];
		return { bay, reach: [0.5, 0.13], ruled: true };
	}
	return { bay: [{ at: 0, fold: 0, open: true }] };
}

function sideStations(bays: number, pattern: readonly SideStation[]): SideStation[] {
	const stations = Array.from({ length: bays }, (_, bay) =>
		pattern.map((station) => ({ ...station, at: (bay + station.at) / bays }))
	).flat();
	return [...stations, { at: 1, fold: 0, open: false }];
}

/** One facet of a round tier: folds alternate at its corners, and piers interrupt the glazing. */
function roundSide({ bay, reach }: BayFolds, i: number): SideStation[] {
	const fold = reach ? bay[0].fold + (i % 2) : 0;
	return sideStations(1, [{ at: 0, fold, open: reach !== undefined || i % 4 !== 0 }]);
}
