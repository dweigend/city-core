/** Bakes closed, outward-oriented members into the opaque indexed stream. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { FacadeLod } from '../facade/facade-types.ts';
import { PAINTS, type Paint, paintOf, type Quad, type ToneName } from './industrial-mesh.ts';
import * as sections from './industrial-sections.ts';
import type { BuildContext } from './industrial-tier-site.ts';
import type { Range } from './industrial-topology.ts';
import * as tubes from './industrial-tubes.ts';

type Points = sections.Points;

/**
 * Lowest detail tier of each ornament group: mullions, inner truss posts and webs; railings and
 * louvers; pipe flanges and inner clips, canopy tie-rods and silo foot rings.
 */
const ORNAMENT = { subdivision: 1, fixtures: 2, fittings: 3 } as const;
/** Detail levels from which tier 1, 2 and 3 apply. */
const TIER_STARTS = [0.35, 0.6, 0.85] as const;
/** Sides of a pipe, and of a stack or silo that has to round its silhouette, per LOD. */
const TUBE_SIDES = [8, 6, 4] as const;
const DRUM_SIDES = [16, 8, 4] as const;
/** Largest elbow turn in radians between two sections per LOD. */
const ARC_STEPS = [Math.PI / 6, Math.PI / 2, Math.PI] as const;

/** Ornament tier in [0, 3]. LOD 1 and 2 share tier 0, and so one mesh at every detail level. */
export function detailTier(detailLevel: number, lod: FacadeLod): number {
	return lod === 0 ? TIER_STARTS.filter((start) => detailLevel >= start).length : 0;
}

/** Writes member geometry and rejects sections crossing the tier's party planes. */
export class IndustrialMembers {
	readonly lod: FacadeLod;

	/** Targets the opaque stream of a build. */
	constructor(
		private readonly build: BuildContext,
		private readonly allowed: sections.PartyClearance
	) {
		this.lod = build.lod;
	}

	/** Whether the build carries an ornament group. */
	shows(ornament: keyof typeof ORNAMENT): boolean {
		return this.build.detail >= ORNAMENT[ornament];
	}

	/** Tests the complete extent of a proposed member or component footprint. */
	fits(points: Points): boolean {
		return points.every(this.allowed);
	}

	/** Emits a rectangular beam or slab whose `width` follows `side`. */
	box(start: Vector3, end: Vector3, side: Vector3, size: Range, paint = PAINTS.steel): void {
		const axis = end.clone().sub(start);
		if (axis.lengthSq() < 1e-10 || size[0] <= 0 || size[1] <= 0) return;
		const [u, v] = sections.sectionAxes(axis.normalize(), side);
		u.multiplyScalar(size[0] / 2);
		v.multiplyScalar(size[1] / 2);
		const corners = [u.clone().add(v).negate(), u.clone().sub(v), u.clone().add(v), v.sub(u)];
		const section = (origin: Vector3) => corners.map((corner) => origin.clone().add(corner));
		this.sweep([section(start), section(end)], paint);
	}

	/** Emits a flat-sided strip of a wall section, `height` meters high from `rise` above it. */
	band(section: Points, height: number, tone: ToneName, rise = 0): void {
		const lower = section.map((point) => point.clone().setY(point.y + rise));
		const upper = lower.map((point) => point.clone().setY(point.y + height));
		this.sweep([lower, upper], paintOf(tone, 'matte'));
	}

	/** Extrudes capped quads. An `anchored` rib omits its first side, which the wall hides. */
	sweep(rings: readonly Points[], paint: Paint, anchored = false): void {
		if (rings.length < 2 || !rings.every((ring) => this.fits(ring))) return;
		const centers = rings.map(center);
		const face = (points: Points, inside: Vector3) =>
			this.build.opaque.quad(quad(points), sections.xyz(center(points).sub(inside)), paint);
		face(rings[0], centers[1]);
		face(rings[rings.length - 1], centers[rings.length - 2]);
		for (let i = 1; i < rings.length; i++) {
			const [lower, upper] = [rings[i - 1], rings[i]];
			const middle = centers[i - 1].clone().lerp(centers[i], 0.5);
			for (let side = anchored ? 1 : 0; side < 4; side++) {
				const next = (side + 1) % 4;
				face([lower[side], lower[next], upper[next], upper[side]], middle);
			}
		}
	}

	/** Emits a smooth cylinder with flat ends that narrows to the radius `tip` at `end`. */
	pipe(start: Vector3, end: Vector3, radius: number, tone: ToneName = 'pipe', tip = radius): void {
		const length = start.distanceTo(end);
		if (length < 1e-5 || radius <= 0) return;
		const turn = (...profile: tubes.TurnedProfile) =>
			tubes.turnedBands([start, end], profile, TUBE_SIDES[this.lod]);
		this.tube(turn([0, 0], [radius, 0], [tip, length], [0, length]), paintOf(tone, 'pipe'));
	}

	/** Turns the open profile of a stack or silo. */
	drum(axis: sections.Line, paint: Paint, ...profile: tubes.TurnedProfile): void {
		this.tube(tubes.turnedBands(axis, profile, DRUM_SIDES[this.lod]), paint);
	}

	/** Emits one continuous pipe through every point, with smooth tangent elbows at its corners. */
	pipeRun(points: Points, radius: number): void {
		if (radius <= 0) return;
		const bands = tubes.runBands(points, radius, TUBE_SIDES[this.lod], ARC_STEPS[this.lod]);
		this.tube(bands, paintOf('pipe', 'pipe'));
	}

	private tube(bands: readonly tubes.TubeBand[], paint: Paint): void {
		if (!bands.every((band) => band.every(({ points }) => this.fits(points)))) return;
		for (const band of bands) tubes.emitTube(this.build.opaque, band, paint);
	}
}

function center(points: Points): Vector3 {
	const sum = new Vector3();
	for (const point of points) sum.add(point);
	return sum.divideScalar(points.length);
}

/** Vertices of a face with metric UVs from its first corner. */
function quad([a, b, c, d]: Points): Quad {
	const width = a.distanceTo(b);
	const height = a.distanceTo(d);
	return [
		{ position: sections.xyz(a), uv: [0, 0] },
		{ position: sections.xyz(b), uv: [width, 0] },
		{ position: sections.xyz(c), uv: [width, height] },
		{ position: sections.xyz(d), uv: [0, height] }
	];
}
