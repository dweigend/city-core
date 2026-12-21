/** Bakes closed, outward-oriented linear members into the opaque indexed stream. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { FacadeLod } from '../facade/facade-types.ts';
import type { IndustrialMeshWriter, IndustrialMeta, IndustrialVertex } from './industrial-mesh.ts';
import { UP, xyz } from './industrial-sections.ts';
import { INDUSTRIAL_FINISH, type IndustrialTone, surfaceMeta } from './industrial-surfaces.ts';

type Ring = readonly Vector3[];
const BOX_CORNERS = [
	[-1, -1],
	[1, -1],
	[1, 1],
	[-1, 1]
] as const;

/** Writes member geometry and rejects sections crossing the tier's party planes. */
export class IndustrialMembers {
	/** Targets the opaque stream at the requested detail level. */
	constructor(
		private readonly mesh: IndustrialMeshWriter,
		readonly lod: FacadeLod,
		private readonly allowed: (point: Vector3) => boolean
	) {}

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

	/** Extrudes matching quadrilateral sections through stations, capping only the two open ends. */
	sweep(rings: readonly Ring[], tone: IndustrialTone, kind: 'steel' | 'slab' = 'slab'): void {
		if (rings.length < 2 || !rings.every((ring) => this.fits(ring))) return;
		const finish = kind === 'slab' ? INDUSTRIAL_FINISH.matte : INDUSTRIAL_FINISH.steel;
		const meta = surfaceMeta(tone, finish);
		const centers = rings.map(center);
		const last = rings.length - 1;
		this.mesh.quad(quad(rings[0]), xyz(centers[0].clone().sub(centers[1])), meta);
		this.mesh.quad(quad(rings[last]), xyz(centers[last].clone().sub(centers[last - 1])), meta);
		for (let s = 1; s <= last; s++) {
			const middle = centers[s - 1].clone().lerp(centers[s], 0.5);
			for (let i = 0; i < 4; i++) {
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

	/** Emits a smooth cylinder or cone with independently flat end caps. */
	pipe(
		start: Vector3,
		end: Vector3,
		radius: number,
		tone: IndustrialTone = 'pipe',
		kind: 'pipe' | 'cone' = 'pipe'
	): void {
		const axis = end.clone().sub(start);
		const length = axis.length();
		if (length < 1e-5 || radius <= 0) return;
		axis.divideScalar(length);
		const segments = [8, 6, 4][this.lod];
		const [across, cross] = sectionAxes(axis, UP);
		const radial = Array.from({ length: segments }, (_, i) => {
			const angle = (i * Math.PI * 2) / segments;
			return across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(cross, Math.sin(angle));
		});
		const lower = translate(radial, start, radius);
		const upper = translate(radial, end, kind === 'cone' ? 0 : radius);
		if (!this.fits(lower) || !this.fits(upper)) return;
		const slope = kind === 'cone' ? radius / length : 0;
		const meta = surfaceMeta(tone, INDUSTRIAL_FINISH.pipe);
		for (let i = 0; i < segments; i++) {
			const next = (i + 1) % segments;
			const normals = [radial[i], radial[next]].map((n) =>
				n.clone().addScaledVector(axis, slope).normalize()
			);
			const outward = radial[i].clone().add(radial[next]);
			this.pipeSide([lower[i], lower[next], upper[next], upper[i]], normals, outward, i, meta);
		}
		this.cap(lower, start, axis.clone().negate(), meta);
		if (kind === 'pipe') this.cap(upper, end, axis, meta);
	}

	/** Emits an eight-triangle octahedral elbow at full detail. */
	joint(point: Vector3, radius: number, tone: IndustrialTone = 'pipe'): void {
		if (this.lod !== 0 || radius <= 0) return;
		const ring = translate(
			[new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0), new Vector3(0, 0, -1)],
			point,
			radius
		);
		const poles = [
			point.clone().addScaledVector(UP, -radius),
			point.clone().addScaledVector(UP, radius)
		];
		if (!this.fits([...ring, ...poles])) return;
		const meta = surfaceMeta(tone, INDUSTRIAL_FINISH.pipe);
		for (const pole of poles) this.cap(ring, pole, pole.clone().sub(point), meta);
	}

	private pipeSide(
		[a, b, c, d]: Ring,
		[first, second]: Ring,
		outward: Vector3,
		index: number,
		meta: IndustrialMeta
	): void {
		const length = a.distanceTo(d);
		const width = a.distanceTo(b);
		const u = width * index;
		if (c.equals(d)) {
			this.mesh.triangle(
				[
					smooth(a, first, u, 0),
					smooth(b, second, u + width, 0),
					smooth(c, first.clone().add(second).normalize(), u + width / 2, length)
				],
				xyz(outward),
				meta
			);
			return;
		}
		this.mesh.quad(
			[
				smooth(a, first, u, 0),
				smooth(b, second, u + width, 0),
				smooth(c, second, u + width, length),
				smooth(d, first, u, length)
			],
			xyz(outward),
			meta
		);
	}

	private cap(ring: Ring, point: Vector3, outward: Vector3, meta: IndustrialMeta): void {
		for (let i = 0; i < ring.length; i++) {
			this.mesh.triangle(
				[vertex(point), vertex(ring[i]), vertex(ring[(i + 1) % ring.length])],
				xyz(outward),
				meta
			);
		}
	}
}

function sectionAxes(axis: Vector3, hint: Vector3): [Vector3, Vector3] {
	const across = hint.clone().addScaledVector(axis, -hint.dot(axis));
	if (across.lengthSq() < 1e-8) {
		across.set(Math.abs(axis.x) < 0.8 ? 1 : 0, 0, Math.abs(axis.x) < 0.8 ? 0 : 1);
		across.addScaledVector(axis, -across.dot(axis));
	}
	across.normalize();
	return [across, new Vector3().crossVectors(axis, across)];
}

function translate(ring: Ring, origin: Vector3, scale = 1): Vector3[] {
	return ring.map((point) => origin.clone().addScaledVector(point, scale));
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

function vertex(point: Vector3): IndustrialVertex {
	return { position: xyz(point), uv: [point.x, point.z] };
}

function smooth(point: Vector3, normal: Vector3, u: number, v: number): IndustrialVertex {
	return { position: xyz(point), normal: xyz(normal), uv: [u, v] };
}
