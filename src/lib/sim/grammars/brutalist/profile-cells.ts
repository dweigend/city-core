/** Carves the apertures of each architectural system into the cells of a tapered tier. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { hashSeed } from '../../seeded-random.ts';
import { WALL } from './brutalist-patch.ts';
import type { TierDesign } from './brutalist-tier.ts';
import type { BrutalistStreams, SurfacePoint, SurfaceStyle } from './brutalist-writer.ts';

/** Four corners from the lower left in outward winding. */
export type CellCorners = readonly [SurfacePoint, SurfacePoint, SurfacePoint, SurfacePoint];

/** Position of a cell in its tier and the largest reveal its section allows. */
export interface CellSite {
	/** Stable wall key of the side (A6). */
	readonly key: string;
	readonly seed: number;
	readonly bay: number;
	readonly level: number;
	/** Whether the course and bay may hold glass. */
	readonly open: boolean;
	/** Reveal limit in meters. */
	readonly clearance: number;
	readonly framed: boolean;
	readonly finish: SurfaceStyle;
	readonly glass: SurfaceStyle;
}

interface Aperture {
	readonly shape: 'rectangle' | 'octagon' | 'triangles';
	/** Clear fractions of the cell width and height. */
	readonly across: number;
	readonly up: number;
	/** Fraction of the authored reveal depth. */
	readonly depth: number;
}

const APERTURES: Readonly<Record<TierDesign['system'], Aperture>> = {
	monolith: { shape: 'rectangle', across: 0.62, up: 0.92, depth: 1 },
	pleat: { shape: 'rectangle', across: 0.84, up: 0.92, depth: 0.35 },
	hypar: { shape: 'rectangle', across: 0.74, up: 0.84, depth: 0.5 },
	continua: { shape: 'octagon', across: 0.86, up: 0.92, depth: 0.65 },
	overhang: { shape: 'rectangle', across: 0.92, up: 0.92, depth: 0.2 },
	isostatic: { shape: 'triangles', across: 0.76, up: 0.76, depth: 0.55 },
	cobogo: { shape: 'rectangle', across: 0.68, up: 0.68, depth: 1 },
	fabric: { shape: 'octagon', across: 0.8, up: 0.86, depth: 0.7 },
	acoustic: { shape: 'rectangle', across: 0.44, up: 0.92, depth: 1 },
	origami: { shape: 'triangles', across: 0.66, up: 0.66, depth: 0.8 },
	quasicrystal: { shape: 'triangles', across: 0.7, up: 0.7, depth: 0.8 },
	foam: { shape: 'octagon', across: 0.72, up: 0.76, depth: 0.8 },
	trabecular: { shape: 'octagon', across: 0.64, up: 0.84, depth: 0.7 },
	solar: { shape: 'rectangle', across: 0.8, up: 0.64, depth: 1 },
	carved: { shape: 'rectangle', across: 0.5, up: 0.6, depth: 0.6 },
	ziggurat: { shape: 'rectangle', across: 0.7, up: 0.62, depth: 0.5 },
	metabolist: { shape: 'octagon', across: 0.6, up: 0.7, depth: 0.8 }
};
const MIN_CELL = 0.7;
const MIN_REVEAL = 0.12;
/** Steepest outward normal that still carries a window. */
const MAX_SLOPE = 0.9;
const PANE_SCALE = 0.95;
const PANE_AO = 0.18;

/** Writes a glazed cell and returns its opening count, or a blank face. */
export function writeCell(
	streams: BrutalistStreams,
	corners: CellCorners,
	design: TierDesign,
	site: CellSite
): number {
	const normal = cellNormal(corners);
	if (!site.open || !castable(corners, normal) || !opened(design, site)) {
		streams.opaque.ruled(corners, site.finish);
		return 0;
	}
	const aperture = APERTURES[design.system];
	const panels = aperture.shape === 'triangles' ? braced(corners, site) : [corners];
	for (const panel of panels) carve(streams, panel, aperture, design.depth, site);
	return panels.length;
}

/** Keeps the Monolith's calm share; its slots stay aligned over a whole giant order. */
function opened({ system, solid, order }: TierDesign, { seed, key, bay, level }: CellSite) {
	if (system !== 'monolith') return true;
	const roll = hashSeed(seed, 'profile-cell', `${key}/${bay}/${Math.floor(level / order)}`);
	return roll / 2 ** 32 < 1.2 - solid;
}

function castable([a, b, c, d]: CellCorners, normal: Vector3): boolean {
	const width = Math.min(a.point.distanceTo(b.point), d.point.distanceTo(c.point));
	const height = Math.min(a.point.distanceTo(d.point), b.point.distanceTo(c.point));
	return Math.min(width, height) >= MIN_CELL && Math.abs(normal.y) < MAX_SLOPE;
}

/** Splits a cell along alternating principal diagonals. */
function braced([a, b, c, d]: CellCorners, { bay, level }: CellSite): SurfacePoint[][] {
	return (bay + level) % 2 === 0
		? [
				[a, b, c],
				[a, c, d]
			]
		: [
				[a, b, d],
				[b, c, d]
			];
}

function carve(
	{ opaque, glass }: BrutalistStreams,
	panel: readonly SurfacePoint[],
	aperture: Aperture,
	depth: number,
	site: CellSite
): void {
	const mouth = apertureCorners(panel, aperture, site.framed);
	const rim = mouth.flat();
	const normal = cellNormal(panel);
	const edges = panel.map((from, i) => from.point.distanceTo(panel[(i + 1) % panel.length].point));
	// A reveal no deeper than its side pier cannot meet the one around a corner.
	const pier = (Math.min(...edges) * (1 - aperture.across)) / 2;
	const reveal = Math.min(depth * aperture.depth, site.clearance, Math.max(MIN_REVEAL, pier));
	const scale = site.framed ? PANE_SCALE : aperture.across;
	const pane = seat(rim, normal, reveal, scale);
	if (site.framed) frame(opaque, panel, mouth, site.finish);
	for (const [i, from] of rim.entries()) {
		const j = (i + 1) % rim.length;
		opaque.ruled([from, rim[j], pane[j], pane[i]], WALL);
	}
	const fan = pane.slice(2).map((_, i) => [0, i + 1, i + 2]);
	glass.face(pane, fan, normal, site.glass);
}

function frame(
	opaque: BrutalistStreams['opaque'],
	panel: readonly SurfacePoint[],
	mouth: readonly (readonly SurfacePoint[])[],
	finish: SurfaceStyle
): void {
	for (const [i, corner] of panel.entries()) {
		const j = (i + 1) % panel.length;
		const own = mouth[i];
		opaque.ruled([corner, panel[j], mouth[j][0], own[own.length - 1]], finish);
		if (own.length > 1) opaque.strip([corner, own[1], own[0]], finish);
	}
}

/** Mouth stations grouped by panel corner; an octagon clips each corner into two. */
function apertureCorners(
	panel: readonly SurfacePoint[],
	{ shape, across, up }: Aperture,
	framed: boolean
): SurfacePoint[][] {
	if (!framed) return panel.map((corner) => [corner]);
	const middle = average(panel);
	if (panel.length === 3) return panel.map((corner) => [blend(middle, corner, across)]);
	const at = (x: number, y: number) => {
		const low = blend(panel[0], panel[1], (1 + x) / 2);
		return blend(low, blend(panel[3], panel[2], (1 + x) / 2), (1 + y) / 2);
	};
	const cut = shape === 'octagon' ? 0.42 : 0;
	const signs = [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	];
	return signs.map(([x, y]) => {
		if (!cut) return [at(x * across, y * up)];
		const side = at(x * across, y * (up - cut));
		const flat = at(x * (across - cut), y * up);
		return x * y > 0 ? [side, flat] : [flat, side];
	});
}

/** Projects the mouth behind its deepest rim station and draws it in, so the pane stays flat. */
function seat(
	rim: readonly SurfacePoint[],
	normal: Vector3,
	depth: number,
	scale: number
): SurfacePoint[] {
	const middle = average(rim);
	const back =
		depth + Math.max(0, ...rim.map(({ point }) => middle.point.clone().sub(point).dot(normal)));
	return rim.map((station) => {
		const { point, u } = blend(middle, station, scale);
		const height = point.clone().sub(middle.point).dot(normal);
		return { point: point.addScaledVector(normal, -height - back), u, ao: PANE_AO };
	});
}

function average(points: readonly SurfacePoint[]): SurfacePoint {
	const point = new Vector3();
	let u = 0;
	for (const station of points) {
		point.add(station.point);
		u += station.u;
	}
	return { point: point.divideScalar(points.length), u: u / points.length };
}

function blend(from: SurfacePoint, to: SurfacePoint, t: number): SurfacePoint {
	return { point: from.point.clone().lerp(to.point, t), u: from.u + (to.u - from.u) * t };
}

function cellNormal(corners: readonly SurfacePoint[]): Vector3 {
	const [a, b, c, d = a] = corners.map(({ point }) => point);
	return c
		.clone()
		.sub(a)
		.cross(d === a ? c.clone().sub(b) : d.clone().sub(b))
		.normalize();
}
