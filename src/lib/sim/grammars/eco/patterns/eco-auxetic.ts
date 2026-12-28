/** Fixed-frame auxetic mechanisms for G13. All lengths are in wall meters. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { EcoTopology } from '../eco-params.ts';

/** Rotating solid square or counterclockwise star and honeycomb cutouts around a cell center. */
export function auxeticOutline(
	pattern: EcoTopology,
	center: Vector2,
	width: number,
	height: number,
	epsilon: number,
	parity: number
): Vector2[] {
	const place = (x: number, y: number) => new Vector2(center.x + width * x, center.y + height * y);
	if (pattern === 'hex') {
		const waist = 0.05 + 0.35 * epsilon;
		return [
			place(-0.44, -0.42),
			place(0.44, -0.42),
			place(waist, 0),
			place(0.44, 0.42),
			place(-0.44, 0.42),
			place(-waist, 0)
		];
	}
	if (pattern === 'cross') {
		return Array.from({ length: 8 }, (_, i) => {
			const angle = (i * Math.PI) / 4;
			const radius = i % 2 === 0 ? 0.47 : 0.08 + 0.36 * epsilon;
			return place(radius * Math.cos(angle), radius * Math.sin(angle));
		});
	}
	const theta = (Math.PI * epsilon) / 4;
	const stretch = Math.cos(theta) + Math.sin(theta);
	const radius = Math.min(width, height) / (Math.SQRT2 * stretch);
	return Array.from({ length: 4 }, (_, i) => {
		const angle = Math.PI / 4 + (i * Math.PI) / 2 + (-1) ** parity * theta;
		return center.clone().add(new Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(radius));
	});
}
