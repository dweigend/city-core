/** Writes planar Brutalist faces into two indexed facade streams. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { MaterialRole } from '../facade/facade-types.ts';
import { FacadeStream } from '../facade/mesh-writer.ts';
import { pinPartyPoint, type WallFrame } from './brutalist-frame.ts';

/** Position in Envelope space and the along-surface finish coordinate in meters. */
export interface SurfacePoint {
	readonly point: Vector3;
	readonly u: number;
	readonly ao?: number;
}

/** Material role and optional interpretation of the two remaining metadata channels. */
export interface SurfaceStyle {
	readonly role: MaterialRole;
	readonly pitch?: number;
	readonly key?: number;
}

/** Opaque and glass share the exact same boundary vertices at every material seam. */
export interface BrutalistStreams {
	readonly opaque: BrutalistWriter;
	readonly glass: BrutalistWriter;
}

/** Exclusive limit for both per-stream and combined GPU vertex addressing. */
export const VERTEX_LIMIT = 65535;

const QUAD = [
	[0, 1, 2],
	[0, 2, 3]
] as const;
const TRIANGLE = [[0, 1, 2]] as const;

/**
 * UV and matMeta contract for the Brutalist shaders:
 *
 * - uv.x is along-face distance in meters. Horizontal surfaces use a metric plan coordinate.
 * - uv.y is (point.y - envelope.datum) / envelope.floorHeight, including fractional and
 *   negative storeys. Concrete finish, glass interior and distant windows use it directly.
 * - matMeta.x is MaterialRole; y is reveal cavity AO in [0, 0.5], zero on exposed surfaces.
 * - Glass z is fitted bay pitch in meters; w is a stable lighting seed in [0, 1).
 *   Glass groups lights with floor(uv.y) and the seed. LOD 2 dressed wall z/w carry metric
 *   pitch/wall width. Other faces use zero for both channels.
 *
 * Indices stay Uint32Array on the CPU. Faces share indices within each plane and split
 * vertices at hard normals and material boundaries.
 */
export class BrutalistWriter extends FacadeStream {
	private readonly edge = new Vector3();
	private readonly normal = new Vector3();

	/** Reserves room for the first faces and binds the vertical chart to the authored datum. */
	constructor(
		private readonly datum: number,
		private readonly floor: number,
		capacity: number,
		private readonly party: readonly WallFrame[]
	) {
		super();
		this.grow(capacity);
	}

	/** Emits an outward polygon already triangulated counterclockwise about its normal. */
	face(
		points: readonly SurfacePoint[],
		triangles: readonly (readonly number[])[],
		normal: Vector3,
		style: SurfaceStyle
	): void {
		const start = this.vertexCount;
		this.reserve(start + points.length, this.indexCount + triangles.length * 3);
		for (const point of points) this.vertex(point, normal, style);
		for (const [a, b, c] of triangles) {
			this.indices[this.indexCount++] = start + a;
			this.indices[this.indexCount++] = start + b;
			this.indices[this.indexCount++] = start + c;
		}
	}

	/** Emits a convex course face; coincident stations may pinch it to a triangle or an edge. */
	strip(points: readonly SurfacePoint[], style: SurfaceStyle): void {
		const contour = distinct(points)
			? points
			: points.filter(
					({ point }, i) => point.distanceToSquared(points[(i + 1) % points.length].point) > 1e-16
				);
		if (contour.length < 3) return;
		const [a, b, c] = contour;
		this.edge.subVectors(b.point, a.point);
		this.normal.subVectors(c.point, a.point).crossVectors(this.edge, this.normal).normalize();
		this.face(contour, contour.length === 4 ? QUAD : TRIANGLE, this.normal, style);
	}

	private reserve(vertices: number, indices: number): void {
		if (vertices >= VERTEX_LIMIT)
			throw new RangeError('Brutalist stream exceeds Uint16 vertex budget');
		if (vertices * 3 <= this.positions.length && indices <= this.indices.length) return;
		this.grow(Math.max(vertices, Math.ceil(indices / 1.5), this.uvs.length));
	}

	private vertex({ point, u, ao = 0 }: SurfacePoint, normal: Vector3, style: SurfaceStyle): void {
		const i = this.vertexCount++;
		const position = this.party.length ? pinPartyPoint(point, this.party) : point;
		position.toArray(this.positions, i * 3);
		normal.toArray(this.normals, i * 3);
		this.uvs[i * 2] = u;
		this.uvs[i * 2 + 1] = (point.y - this.datum) / this.floor;
		const meta = i * 4;
		this.matMeta[meta] = style.role;
		this.matMeta[meta + 1] = ao;
		this.matMeta[meta + 2] = style.pitch ?? 0;
		this.matMeta[meta + 3] = style.key ?? 0;
	}
}

function distinct(points: readonly SurfacePoint[]): boolean {
	for (let i = 0; i < points.length; i++) {
		if (points[i].point.distanceToSquared(points[(i + 1) % points.length].point) <= 1e-16)
			return false;
	}
	return true;
}
