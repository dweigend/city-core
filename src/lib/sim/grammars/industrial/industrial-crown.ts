/** Fits a child-lattice roof monitor or lantern to the highest available tier. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { Envelope } from '../../envelope/envelope.ts';
import { edgeNormal, offsetRing, ringCentroid, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import { contains, type Edge, edges, type Ring } from '../../grid/planar-geometry.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import type { FacadeLod } from '../facade/facade-types.ts';
import { type IndustrialMeshWriter, PAINTS } from './industrial-mesh.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { DOWNWARD, emitDeck } from './industrial-roof.ts';
import { atHeight, type PartyClearance, partyClearance, xyz } from './industrial-sections.ts';
import * as lattice from './industrial-topology.ts';

type Range = lattice.Range;
type TierLattice = lattice.TierLattice;

/** Footprint share of the deck below and largest height in meters. */
const LANTERN = { scale: 0.64, maxHeight: 2.45 } as const;
const MONITOR = { scale: 0.43, maxHeight: 1.8 } as const;
/** Smallest deck radius that carries a crown in meters, and crown height per deck radius. */
const DRUM = { minRadius: 0.62, ratio: 0.75 } as const;
/** Lantern roof: rise per drum radius, reach past every rib face and edge height in meters. */
const CAP = { ratio: 0.61, eaves: 0.2, fascia: 0.1 } as const;
/** Radius share at which a pointed tier is cut to a deck, and its lowest top storey in meters. */
const TRUNCATE = { share: 0.33, minStorey: 0.65 } as const;

/** Grid lines of the rectangle search. Corner lines are exact for right-angled wings. */
const LINES = { maxCorners: 12, even: 10 } as const;
const EPSILON = 1e-6;
/** Extents along both axes of a frame. */
type Rectangle = readonly [Range, Range];

/** Tiers below the crown, and the crown's drum with the party planes it must respect. */
interface CrownPlan {
	readonly tiers: readonly TierLattice[];
	readonly drum?: TierLattice;
	/** Peak elevation of a lantern roof. */
	readonly apex?: number;
	readonly clearance?: PartyClearance;
}

/** Selects a crown and, for lanterns, opens a matching flat shoulder below the drum. */
export function planCrown(envelope: Envelope, params: IndustrialParams, lod: FacadeLod): CrownPlan {
	const { crown: mode } = params;
	const tiers = lattice.buildLattice(envelope, lod);
	const [tier] = [...tiers].sort((a, b) => b.volume.topY - a.volume.topY);
	const { openTop = false, key } = tier.volume;
	if (mode === 'off' || (mode === 'auto' && openTop && tier.profile.length <= 2)) return { tiers };
	const lantern = mode === 'lantern' || openTop;
	const { scale, maxHeight } = lantern ? LANTERN : MONITOR;
	const top = openTop ? truncate(tier) : tier;
	const deck = top.deck;
	const radius = ringMeanRadius(deck);
	const ring = fitCrownRing(deck, scale);
	if (!ring || radius < DRUM.minRadius) return { tiers };
	const bottomY = top.volume.topY;
	const height = Math.min(maxHeight, radius * DRUM.ratio);
	const topY = bottomY + height;
	const clearance = partyClearance(tier);
	const extent = lantern ? [...offsetRing(ring, CAP.eaves), ringCentroid(ring)] : ring;
	if (!extent.every((point) => clearance(atHeight(point, topY)))) return { tiers };
	const base = { key: `${key}/crown`, tierIndex: tiers.length, ring, bottomY, topY };
	// The drum height is one storey so that the clerestory is a continuous band.
	const floors = [bottomY, height] as const;
	const volume = { ...base, isTerrace: false, openTop: lantern };
	const drum = lattice.buildTier(volume, floors, lod);
	const apex = lantern ? topY + ringMeanRadius(ring) * CAP.ratio : undefined;
	return { tiers: tiers.map((item) => (item === tier ? top : item)), drum, apex, clearance };
}

/** Roofs the lantern with eaves that cover its ribs: flat soffit, fascia and pyramidal cap. */
export function emitCrownCap(mesh: IndustrialMeshWriter, tier: TierLattice, apex: number): void {
	const { ring, topY } = tier.volume;
	const eaves = offsetRing(ring, CAP.eaves);
	const peak = atHeight(ringCentroid(ring), apex + CAP.fascia);
	emitDeck(mesh, [eaves], topY, DOWNWARD, PAINTS.cap);
	for (const [a, b] of edges(eaves)) {
		const [start, end] = [atHeight(a, topY + CAP.fascia), atHeight(b, topY + CAP.fascia)];
		const width = start.distanceTo(end);
		const tangent = end.clone().sub(start).divideScalar(width);
		const outward: Vec3 = [-tangent.z, 0, tangent.x];
		// Metric in the roof plane: seams climb square to the eaves on every slope.
		const climb = peak.clone().sub(start);
		const along = climb.dot(tangent);
		const slant = climb.addScaledVector(tangent, -along).length();
		const at = (point: Vector3, uv: Vec2) => ({ position: xyz(point), uv });
		const [lower, upper] = [at(start, [0, 0]), at(end, [width, 0])];
		const foot = at(atHeight(a, topY), [0, -CAP.fascia]);
		const head = at(atHeight(b, topY), [width, -CAP.fascia]);
		mesh.quad([foot, head, upper, lower], outward, PAINTS.cap);
		const tip = at(peak, [along, slant]);
		mesh.quad([lower, upper, tip, tip], outward, PAINTS.cap);
	}
}

/** Cuts a pointed tier where it narrows to a deck that can carry a crown. */
function truncate(tier: TierLattice): TierLattice {
	const topY = tier.narrowed(TRUNCATE.share);
	const ring = tier.section(topY);
	const storeys = tier.storeys.filter((y) => y < topY);
	const thin = storeys.length > 1 && topY - storeys[storeys.length - 1] < TRUNCATE.minStorey;
	return new lattice.TierLattice(
		{ ...tier.volume, topY, openTop: false },
		[...tier.profile.filter(({ y }) => y < topY), { y: topY, ring }],
		[...(thin ? storeys.slice(0, -1) : storeys), topY]
	);
}

/** Scales a convex deck, or the largest rectangle inside one wing of a concave deck. */
function fitCrownRing(ring: Ring, scale: number): Ring | undefined {
	const outline = ring.some((_, i) => lattice.isReflex(ring, i)) ? largestRectangle(ring) : ring;
	if (!outline) return;
	const [cx, cz] = ringCentroid(outline);
	return outline.map(([x, z]) => [cx + (x - cx) * scale, cz + (z - cz) * scale]);
}

/** Largest rectangle parallel to a wall, wound like `ring`, or undefined where none fits. */
function largestRectangle(ring: Ring): Ring | undefined {
	let best: { readonly size: number; readonly corners: Ring } | undefined;
	const seen = new Set<number>();
	for (const edge of ring.keys()) {
		const [x, z] = edgeNormal(ring, edge);
		// Quarter turns of a frame describe the same rectangles.
		const angle = Math.round((Math.atan2(z, x) * 720) / Math.PI + 1440) % 360;
		if (seen.has(angle)) continue;
		seen.add(angle);
		const rectangle = largestInFrame(ring.map(([px, pz]) => [px * z - pz * x, px * x + pz * z]));
		if (!rectangle || area(rectangle) <= (best?.size ?? 0) + EPSILON) continue;
		const [[left, right], [low, high]] = rectangle;
		const world = (u: number, v: number): Vec2 => [u * z + v * x, v * z - u * x];
		const corners = [world(left, high), world(right, high), world(right, low), world(left, low)];
		best = { size: area(rectangle), corners };
	}
	return best?.corners;
}

/** Largest axis-parallel rectangle between the grid lines of a ring that no wall enters. */
function largestInFrame(ring: Ring): Rectangle | undefined {
	const [columns, rows] = [gridSpans(ring.map(([x]) => x)), gridSpans(ring.map(([, z]) => z))];
	const walls = edges(ring);
	const isInside = (rectangle: Rectangle) => {
		const [x, z] = rectangle.map(([low, high]) => (low + high) / 2);
		return !walls.some((wall) => enters(wall, rectangle)) && contains(ring, [x, z]);
	};
	const candidates = columns.flatMap((column) => rows.map((row): Rectangle => [column, row]));
	return candidates.sort((a, b) => area(b) - area(a)).find(isInside);
}

/** Intervals between every pair of candidate lines along one axis. */
function gridSpans(values: readonly number[]): Range[] {
	const [low, high] = [Math.min(...values), Math.max(...values)];
	const even = lattice.range(LINES.even + 1).map((i) => low + ((high - low) * i) / LINES.even);
	const corners = values.length > LINES.maxCorners ? [] : values;
	const sorted = [...corners, ...even].sort((a, b) => a - b);
	const lines = sorted.filter((value, i) => i === 0 || value - sorted[i - 1] > EPSILON);
	return lines.flatMap((from, i) => lines.slice(i + 1).map((to) => [from, to] as const));
}

function area([[left, right], [low, high]]: Rectangle): number {
	return (right - left) * (high - low);
}

/** Whether a segment passes through the open interior of a rectangle. */
function enters([a, b]: Edge, rectangle: Rectangle): boolean {
	let [from, to] = [0, 1];
	for (const axis of [0, 1] as const) {
		const run = b[axis] - a[axis];
		const [near, far] = [rectangle[axis][0] + EPSILON, rectangle[axis][1] - EPSILON];
		if (Math.abs(run) < EPSILON && (a[axis] <= near || a[axis] >= far)) return false;
		if (Math.abs(run) < EPSILON) continue;
		const crossings = [(near - a[axis]) / run, (far - a[axis]) / run];
		from = Math.max(from, Math.min(...crossings));
		to = Math.min(to, Math.max(...crossings));
	}
	return from < to;
}
