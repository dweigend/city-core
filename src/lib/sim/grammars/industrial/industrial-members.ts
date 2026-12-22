/** Bakes closed, outward-oriented linear members into the opaque indexed stream. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { FacadeLod } from '../facade/facade-types.ts';
import type { IndustrialMeshWriter, IndustrialMeta, IndustrialVertex } from './industrial-mesh.ts';
import { sectionAxes, xyz } from './industrial-sections.ts';
import {
	INDUSTRIAL_FINISH,
	type IndustrialFinish,
	type IndustrialTone,
	surfaceMeta
} from './industrial-surfaces.ts';
import {
	emitTube,
	runBands,
	type TubeBand,
	type TurnedCorner,
	turnedBands
} from './industrial-tubes.ts';

type Ring = readonly Vector3[];
const BOX_CORNERS = [
	[-1, -1],
	[1, -1],
	[1, 1],
	[-1, 1]
] as const;
/** Sides of a round section per LOD. */
const TUBE_SEGMENTS = [8, 6, 4] as const;
/** Sides of a stack or silo per LOD, enough to round its silhouette at street level. */
const DRUM_SEGMENTS = [16, 8, 4] as const;
/** Largest elbow turn in radians between two sections per LOD. */
const ARC_STEPS = [Math.PI / 6, Math.PI / 2, Math.PI] as const;

/** Distance and ornament level of one build. */
interface MemberDetail {
	readonly lod: FacadeLod;
	/** Detail tier, see `INDUSTRIAL_DETAIL`. */
	readonly detail: number;
}

/** Writes member geometry and rejects sections crossing the tier's party planes. */
export class IndustrialMembers {
	readonly lod: FacadeLod;
	readonly detail: number;

	/** Targets the opaque stream at the requested levels. */
	constructor(
		private readonly mesh: IndustrialMeshWriter,
		{ lod, detail }: MemberDetail,
		private readonly allowed: (point: Vector3) => boolean
	) {
		this.lod = lod;
		this.detail = detail;
	}

	/** Tests the complete extent of a proposed member or component footprint. */
	fits(points: Ring): boolean {
		return points.every(this.allowed);
	}

	/** Emits a box-section steel beam or matte slab. */
	box(
		start: Vector3,
		end: Vector3,
		side: Vector3,
		[width, depth]: readonly [number, number],
		tone: IndustrialTone = 'metal',
		kind: 'steel' | 'slab' = 'steel'
	): void {
		const axis = end.clone().sub(start);
		if (axis.lengthSq() < 1e-10 || width <= 0 || depth <= 0) return;
		const [across, cross] = sectionAxes(axis.normalize(), side);
		const offsets = BOX_CORNERS.map(([u, v]) =>
			across
				.clone()
				.multiplyScalar((u * width) / 2)
				.addScaledVector(cross, (v * depth) / 2)
		);
		this.prism(translate(offsets, start), translate(offsets, end), tone, kind);
	}

	/** Sweeps a rib whose first side is buried in the wall and would only show through clear glass. */
	anchored(rings: readonly Ring[], tone: IndustrialTone): void {
		this.sweep(rings, tone, 'slab', 1);
	}

	/** Extrudes quadrilateral sections through stations, capped at both ends, from `firstSide` on. */
	sweep(
		rings: readonly Ring[],
		tone: IndustrialTone,
		kind: 'steel' | 'slab' = 'slab',
		firstSide = 0
	): void {
		if (rings.length < 2 || !rings.every((ring) => this.fits(ring))) return;
		const finish = kind === 'slab' ? INDUSTRIAL_FINISH.matte : INDUSTRIAL_FINISH.steel;
		const meta = surfaceMeta(tone, finish);
		const centers = rings.map(center);
		const last = rings.length - 1;
		this.mesh.quad(quad(rings[0]), xyz(centers[0].clone().sub(centers[1])), meta);
		this.mesh.quad(quad(rings[last]), xyz(centers[last].clone().sub(centers[last - 1])), meta);
		for (let s = 1; s <= last; s++) {
			const middle = centers[s - 1].clone().lerp(centers[s], 0.5);
			for (let i = firstSide; i < 4; i++) {
				const next = (i + 1) % 4;
				const points = [rings[s - 1][i], rings[s - 1][next], rings[s][next], rings[s][i]];
				this.mesh.quad(quad(points), xyz(center(points).sub(middle)), meta);
			}
		}
	}

	/** Extrudes a quadrilateral between two matching sections with flat face normals. */
	prism(lower: Ring, upper: Ring, tone: IndustrialTone, kind: 'steel' | 'slab' = 'slab'): void {
		this.sweep([lower, upper], tone, kind);
	}

	/** Emits a smooth cylinder with flat ends, or a cone closing at `end`. */
	pipe(
		start: Vector3,
		end: Vector3,
		radius: number,
		tone: IndustrialTone = 'pipe',
		kind: 'pipe' | 'cone' = 'pipe'
	): void {
		const length = start.distanceTo(end);
		if (length < 1e-5 || radius <= 0) return;
		const wall: TurnedCorner[] = kind === 'cone' ? [] : [[radius, length]];
		const profile: TurnedCorner[] = [[0, 0], [radius, 0], ...wall, [0, length]];
		const meta = surfaceMeta(tone, INDUSTRIAL_FINISH.pipe);
		this.turned([start, end], profile, TUBE_SEGMENTS[this.lod], meta);
	}

	/** Turns the open profile of a stack or silo, clad like the facade unless `finish` differs. */
	drum(
		axis: readonly [Vector3, Vector3],
		profile: readonly TurnedCorner[],
		tone: IndustrialTone,
		finish: IndustrialFinish = INDUSTRIAL_FINISH.cladding
	): void {
		this.turned(axis, profile, DRUM_SEGMENTS[this.lod], surfaceMeta(tone, finish));
	}

	/** Emits one continuous pipe through every point, with smooth tangent elbows at its corners. */
	pipeRun(points: Ring, radius: number, tone: IndustrialTone = 'pipe'): void {
		if (radius <= 0) return;
		const bands = runBands(points, radius, TUBE_SEGMENTS[this.lod], ARC_STEPS[this.lod]);
		this.tube(bands, surfaceMeta(tone, INDUSTRIAL_FINISH.pipe));
	}

	/** Turns a profile of radii and rises around the axis from `start` toward `end`. */
	private turned(
		[start, end]: readonly [Vector3, Vector3],
		profile: readonly TurnedCorner[],
		segments: number,
		meta: IndustrialMeta
	): void {
		const axis = end.clone().sub(start).normalize();
		this.tube(turnedBands(start, axis, profile, segments), meta);
	}

	private tube(bands: readonly TubeBand[], meta: IndustrialMeta): void {
		if (!bands.every(([lower, upper]) => this.fits(lower.points) && this.fits(upper.points)))
			return;
		emitTube(this.mesh, bands, meta);
	}
}

function translate(ring: Ring, origin: Vector3): Vector3[] {
	return ring.map((point) => origin.clone().add(point));
}

function center(points: Ring): Vector3 {
	return points.reduce((point, next) => point.add(next), new Vector3()).divideScalar(points.length);
}

function quad([a, b, c, d]: Ring): readonly [
	IndustrialVertex,
	IndustrialVertex,
	IndustrialVertex,
	IndustrialVertex
] {
	const width = a.distanceTo(b);
	const height = a.distanceTo(d);
	return [
		{ position: xyz(a), uv: [0, 0] },
		{ position: xyz(b), uv: [width, 0] },
		{ position: xyz(c), uv: [width, height] },
		{ position: xyz(d), uv: [0, height] }
	];
}
