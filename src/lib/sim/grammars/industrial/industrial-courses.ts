/** Wall courses: one storey of one wall with its folds, panels, recesses and glass normals. */

import { mitreOffset } from '../../envelope/ring-mitre.ts';
import { dot, type Ring, unit } from '../../grid/planar-geometry.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import { PAINTS, type Paint, type Quad, type Vertex } from './industrial-mesh.ts';
import type { BuildContext, TierSite } from './industrial-tier-site.ts';
import * as lattice from './industrial-topology.ts';

type Range = lattice.Range;

/** One horizontal section of a wall panel or cutout in edge and storey fractions. */
type WallSection = readonly [left: number, right: number, v: number];
/** Samples the shading normal at an edge fraction and a course fraction. */
export type GlassNormal = (u: number, v: number) => Vec3;

/** Folds of at least this angle in radians stay crisp, like the corners of the ribs. */
const SOFT_FOLD = (32 * Math.PI) / 180;
/** Shallowest reveal and probing depth in meters, and longest inset per edge at a reflex corner. */
const RECESS = { min: 0.06, probe: 0.01, maxShare: 0.2 } as const;

// A reveal samples each immutable ring many times. Keep just its last inset per corner.
const recentInsets = new WeakMap<Ring, { readonly depth: number; readonly point: Vec2 }[]>();

/** One storey on one wall edge. A coordinate `v` is a fraction of its height, `u` of its edge. */
export class WallCourse {
	readonly bays: number;
	readonly bottom: number;
	readonly top: number;
	readonly height: number;
	readonly outward: Vec3;
	/** Profile folds inside the course as height fractions. */
	readonly folds: readonly number[];
	/** Whether this is the building's ground floor. */
	readonly ground: boolean;
	readonly cladding: Paint;

	/** Frames one storey between its two boundaries and samples the folds inside it. */
	constructor(
		readonly site: TierSite,
		readonly edge: number,
		readonly storey: number
	) {
		const { tier, params } = site;
		const [bottom, top] = tier.storeys.slice(storey, storey + 2);
		const [x, z] = tier.normal(edge);
		[this.bottom, this.top, this.height] = [bottom, top, top - bottom];
		this.bays = site.bays(edge);
		this.outward = [x, 0, z];
		this.folds = tier.levels.map((y) => (y - bottom) / this.height).filter((v) => v > 0 && v < 1);
		this.ground = tier.volume.tierIndex === 0 && storey === 0;
		const base = this.ground && params.zoning === 'plinth-gate';
		this.cladding = base ? PAINTS.plinth : PAINTS.wall;
	}

	/** Whether the course meets its tier's roof line. */
	get isAttic(): boolean {
		return this.storey === this.site.tier.storeys.length - 2;
	}

	/** Section ring at `v`. */
	ring(v: number): Ring {
		return this.site.tier.section(this.bottom + this.height * v);
	}

	/** Surface point, optionally recessed along the ring mitres. */
	vertex(u: number, v: number, depth = 0, uv?: Vec2): Vertex {
		const { edge } = this;
		const { tier } = this.site;
		const y = this.bottom + this.height * v;
		const ring = tier.section(y);
		const next = (edge + 1) % ring.length;
		const start = depth ? insetCorner(ring, edge, depth) : ring[edge];
		const end = depth ? insetCorner(ring, next, depth) : ring[next];
		const x = start[0] + (end[0] - start[0]) * u;
		const z = start[1] + (end[1] - start[1]) * u;
		return { position: [x, y, z], uv: uv ?? wallUv(tier, edge, u, y) };
	}

	/** Both ends of an interval and every fold between them. */
	sections(bottom: number, top: number): number[] {
		return [bottom, ...this.folds.filter((v) => v > bottom && v < top), top];
	}

	/** Emits a solid strip, split at each fold. */
	strip(across: Range, rise: Range, paint: Paint): void {
		if (rise[1] <= rise[0] || across[1] <= across[0]) return;
		const [left, right] = across;
		const heights = this.sections(rise[0], rise[1]);
		for (let i = 1; i < heights.length; i++) {
			this.panel([left, right, heights[i - 1]], [left, right, heights[i]], paint);
		}
	}

	/** Emits one planar exterior patch. */
	panel(lower: WallSection, upper: WallSection, paint: Paint): void {
		const corners = [
			this.vertex(lower[0], lower[2]),
			this.vertex(lower[1], lower[2]),
			this.vertex(upper[1], upper[2]),
			this.vertex(upper[0], upper[2])
		] as const;
		shellQuad(this.site.build, corners, this.outward, paint);
	}

	/** Mean of both faces on every soft fold, linear between. Undefined without soft folds. */
	glassNormals(): GlassNormal | undefined {
		const { site, edge, bottom, height } = this;
		const { reference, levels } = site.tier;
		const own = site.tier.normal(edge);
		const [previous, next] = lattice.neighbors(reference, edge);
		const start = softMean(own, site.tier.normal(previous));
		const end = softMean(own, site.tier.normal(next));
		const pitches = wallPitches(site.tier, edge);
		const flatRise = pitches.every((pitch) => pitch === pitches[0]);
		if (start === own && end === own && flatRise) return;
		return (u, v) => {
			const x = start[0] + (end[0] - start[0]) * u;
			const z = start[1] + (end[1] - start[1]) * u;
			const pitch = pitchAt(levels, pitches, bottom + height * v);
			const flat = Math.cos(pitch) / Math.hypot(x, z);
			return [x * flat, Math.sin(pitch), z * flat];
		};
	}
}

/** Metric cladding coordinates: meters from the wall's centerline and up its slope. */
export function wallUv(tier: lattice.TierLattice, edge: number, u: number, y: number): Vec2 {
	return [(u - 0.5) * lattice.edgeWidth(tier.section(y), edge), tier.travel(edge, y)];
}

/** Emits an exterior quad and its inward dark face when rooms are visible. */
export function shellQuad(build: BuildContext, corners: Quad, outward: Vec3, paint: Paint): void {
	build.opaque.quad(corners, outward, paint);
	if (build.interior) build.opaque.quad(corners, opposite(outward), PAINTS.interior);
}

/** Flips a unit direction for a face seen from the reverse side. */
function opposite([x, y, z]: Vec3): Vec3 {
	return [-x, -y, -z];
}

/** Offsets one corner inward, limiting the travel of reflex mitres on short neighboring edges. */
export function insetCorner(ring: Ring, corner: number, depth: number): Vec2 {
	const known = recentInsets.get(ring)?.[corner];
	if (known?.depth === depth) return known.point;
	const before = (corner + ring.length - 1) % ring.length;
	const shorter = Math.min(lattice.edgeWidth(ring, before), lattice.edgeWidth(ring, corner));
	const reach = lattice.isReflex(ring, corner) ? Math.min(depth, RECESS.maxShare * shorter) : depth;
	const point = mitreOffset(ring, corner, -reach);
	lattice.remember(recentInsets, ring, () => [])[corner] = { depth, point };
	return point;
}

/** Fraction of the edge recessed by `depth` at `along` meters from the start of its wall face. */
export function recessFraction(ring: Ring, edge: number, along: number, depth: number): number {
	const face = Math.max(lattice.edgeWidth(ring, edge), 1e-6);
	const [start, end] = cornerDrift(ring, edge, depth);
	return (along - start) / Math.max(face - start - end, 1e-6);
}

/** Reduces the depth, then the width of a pane until it ends before the inset corners. */
export function fitRecess(ring: Ring, edge: number, bays: number, center: number, size: Range) {
	const face = lattice.edgeWidth(ring, edge);
	const [start, end] = cornerDrift(ring, edge, RECESS.probe).map((drift) =>
		Math.max(0, drift / RECESS.probe)
	);
	const pier = (face / bays - size[0]) / 2;
	const depth = Math.min(size[1], Math.max(RECESS.min, pier / Math.max(start, end, 1e-6)));
	const half = Math.min(center * face - start * depth, (1 - center) * face - end * depth);
	return { depth, width: Math.min(size[0], 2 * half) };
}

/** Travel of both inset corners toward the middle of the edge in meters. */
function cornerDrift(ring: Ring, edge: number, depth: number): Range {
	const next = (edge + 1) % ring.length;
	const [a, b] = [ring[edge], ring[next]];
	const face = Math.max(lattice.edgeWidth(ring, edge), 1e-6);
	const [x, z] = [(b[0] - a[0]) / face, (b[1] - a[1]) / face];
	const [start, end] = [insetCorner(ring, edge, depth), insetCorner(ring, next, depth)];
	return [(start[0] - a[0]) * x + (start[1] - a[1]) * z, (b[0] - end[0]) * x + (b[1] - end[1]) * z];
}

/** Upward pitch of the wall normal in radians at both ends of every profile segment. */
function wallPitches(tier: lattice.TierLattice, edge: number): number[] {
	const { levels } = tier;
	const reach = tier.reach(edge);
	const faces = levels
		.slice(1)
		.map((y, i) => Math.atan2(reach[i] - reach[i + 1], Math.max(y - levels[i], 1e-6)));
	const blend = (pitch: number, neighbor = pitch) =>
		Math.abs(pitch - neighbor) < SOFT_FOLD ? (pitch + neighbor) / 2 : pitch;
	return faces.flatMap((pitch, i) => [blend(pitch, faces[i - 1]), blend(pitch, faces[i + 1])]);
}

/** Pitch at elevation `y`, linear within its profile segment. */
function pitchAt(levels: readonly number[], pitches: readonly number[], y: number): number {
	if (!pitches.length) return 0;
	const [upper, share] = lattice.locate(levels, y);
	const low = pitches[2 * upper - 2];
	return low + (pitches[2 * upper - 1] - low) * share;
}

/** Mean direction of two faces that meet in a soft fold, otherwise the first face unchanged. */
function softMean(own: Vec2, neighbor: Vec2): Vec2 {
	const cosine = dot(own, neighbor);
	const soft = cosine > Math.cos(SOFT_FOLD) && cosine <= 1 - 1e-9;
	return soft ? unit([own[0] + neighbor[0], own[1] + neighbor[1]]) : own;
}
