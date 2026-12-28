/** Eases the outer sides of the Continua field into the wall plane and closes the flat rest. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { radialNormal, type SurfacePoint, type WallFrame } from '../core/brutalist-frame.ts';
import { WALL } from '../core/brutalist-patch.ts';
import type { BrutalistWriter } from '../core/brutalist-writer.ts';
import type { Saddle, saddleTile } from './continua-field.ts';

/** Phase from which the inset of an outer tile fades, beyond every throat. */
const FADE = 0.62 * Math.PI;
/** Least outward part of a normal, so that the sharp rim of a land keeps one on the side itself. */
const MIN_FACING = 1e-9;

/** Remaining share of an inset and its derivative by the phase. */
interface Ease {
	readonly share: number;
	readonly rate: number;
}

const FULL: Ease = { share: 1, rate: 0 };

/**
 * Fades the inset phase `z` to zero toward the outer sides of a tile, so that the field meets the
 * wall without a step, and turns the unscaled gradient in `normal` with it.
 */
export function easedInset(
	{ border, scaleX, scaleY, depth }: Saddle,
	normal: Vector3,
	x: number,
	y: number,
	z: number
): number {
	const across = border[x < 0 ? 3 : 1] ? ease(x) : FULL;
	const up = border[y < 0 ? 0 : 2] ? ease(y) : FULL;
	const share = across.share * up.share;
	if (share === 1) return z;
	const lift = (normal.z * z * depth) / Math.PI;
	normal.x = normal.x * share + (lift * across.rate * up.share) / scaleX;
	normal.y = normal.y * share + (lift * up.rate * across.share) / scaleY;
	normal.z = Math.max(normal.z, MIN_FACING);
	return z * share;
}

function ease(phase: number): Ease {
	const span = Math.PI - FADE;
	const progress = Math.min(1, Math.max(0, (Math.abs(phase) - FADE) / span));
	return {
		share: 1 - progress * progress * (3 - 2 * progress),
		rate: (-6 * progress * (1 - progress) * Math.sign(phase)) / span
	};
}

/** Fills the wall plane between the outer sides of a tile and the bounds of its bay. */
export function closeTile(
	opaque: BrutalistWriter,
	frame: WallFrame,
	outer: readonly SurfacePoint[],
	edges: ReturnType<typeof saddleTile>['edges'],
	border: readonly boolean[]
): void {
	for (const [j, edge] of edges.entries()) {
		if (!border[j]) continue;
		const mid = 2 + Math.floor(edge.length / 2);
		const faces = [[0, 1, mid]];
		for (let i = 3; i < edge.length + 2; i++) faces.push([Number(i > mid), i, i - 1]);
		const ring = [outer[j], outer[(j + 1) % 4], ...edge];
		const normals = ring.map(({ u }) => radialNormal(frame, u));
		opaque.face(ring, faces, frame.normal, WALL, normals);
	}
}
