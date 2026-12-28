/** Horizontal faces that close a tier, a roof or a roof body over a whole ring. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Matrix4 } from 'three/src/math/Matrix4.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import type { Vec2 } from '../../../ports.ts';
import type { MaterialRole } from '../../facade/facade-types.ts';
import type { EcoTier } from './eco-layout.ts';
import type { EcoMeshWriter } from './eco-mesh-writer.ts';

/** Horizontal face at a world height in meters. */
export interface RingCap {
	readonly role: MaterialRole;
	readonly y: number;
	readonly isUp: boolean;
}

/** Smallest ring worth a face in square meters. */
const MIN_AREA = 1e-6;
const IDENTITY = new Matrix4();

/** Fills an XZ ring with triangles that face up or down. */
export function fillRing(
	mesh: EcoMeshWriter,
	ring: readonly Vec2[],
	{ role, y, isUp }: RingCap
): void {
	const points = ring.map(([x, z]) => new Vector2(x, z));
	if (points.length < 3 || Math.abs(ShapeUtils.area(points)) < MIN_AREA) return;
	for (const face of ShapeUtils.triangulateShape(points, [])) {
		const corners = face.map((index) => ring[index]);
		// A positive XZ area faces down, because X × Z points to -Y.
		const isDown = ShapeUtils.area(face.map((index) => points[index])) > 0;
		const [a, b, c] = isDown === isUp ? corners.toReversed() : corners;
		const last = [c[0], y, c[1]];
		mesh.face(IDENTITY, role, [a[0], y, a[1], b[0], y, b[1], ...last, ...last]);
	}
}

/** Ring of a tier moved inward along its corner bisectors by `reach` meters. */
export function insetRing({ walls }: EcoTier, reach: number): Vec2[] {
	return walls.map(({ scope: { origin, u, w }, cuts }): Vec2 => {
		const x = -reach * (cuts.start?.[0] ?? 0);
		return [origin[0] + u[0] * x - w[0] * reach, origin[2] + u[2] * x - w[2] * reach];
	});
}
