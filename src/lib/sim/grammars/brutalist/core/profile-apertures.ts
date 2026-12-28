/** Aperture shapes, dimensions and mouth stations on the sloped cells of each system. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { SurfacePoint } from './brutalist-frame.ts';
import type { TierDesign } from './brutalist-tier.ts';

/** Shape and clear shares of a sloped cell. */
export interface Aperture {
	readonly shape: 'rectangle' | 'octagon' | 'triangles';
	/** Clear fractions of the cell width and height. */
	readonly across: number;
	readonly up: number;
	/** Fraction of the authored reveal depth. */
	readonly depth: number;
	/** Whether `splay` narrows the reveal toward the glass. */
	readonly splayed?: boolean;
}

/** System-specific shape and proportions. */
export const APERTURES: Readonly<Record<TierDesign['system'], Aperture>> = {
	monolith: { shape: 'rectangle', across: 0.62, up: 0.92, depth: 1 },
	pleat: { shape: 'rectangle', across: 0.84, up: 0.92, depth: 0.35 },
	hypar: { shape: 'rectangle', across: 0.74, up: 0.84, depth: 0.5 },
	continua: { shape: 'octagon', across: 0.86, up: 0.92, depth: 0.65 },
	overhang: { shape: 'rectangle', across: 0.92, up: 0.92, depth: 0.2 },
	isostatic: { shape: 'triangles', across: 0.76, up: 0.76, depth: 0.55 },
	cobogo: { shape: 'rectangle', across: 0.68, up: 0.68, depth: 1, splayed: true },
	fabric: { shape: 'octagon', across: 0.8, up: 0.86, depth: 0.7 },
	acoustic: { shape: 'rectangle', across: 0.44, up: 0.92, depth: 1 },
	origami: { shape: 'triangles', across: 0.66, up: 0.66, depth: 0.8 },
	quasicrystal: { shape: 'triangles', across: 0.7, up: 0.7, depth: 0.8, splayed: true },
	foam: { shape: 'octagon', across: 0.72, up: 0.76, depth: 0.8, splayed: true },
	trabecular: { shape: 'octagon', across: 0.64, up: 0.84, depth: 0.7, splayed: true },
	solar: { shape: 'rectangle', across: 0.8, up: 0.64, depth: 1 },
	carved: { shape: 'rectangle', across: 0.5, up: 0.6, depth: 0.6 },
	ziggurat: { shape: 'rectangle', across: 0.7, up: 0.62, depth: 0.5 },
	metabolist: { shape: 'octagon', across: 0.6, up: 0.7, depth: 0.8 }
};

/** Mouth stations grouped by panel corner; an octagon clips each corner into two. */
export function apertureCorners(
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

/** Mean position and wall station of `points`. */
export function average(points: readonly SurfacePoint[]): SurfacePoint {
	const point = new Vector3();
	let u = 0;
	for (const station of points) {
		point.add(station.point);
		u += station.u;
	}
	return { point: point.divideScalar(points.length), u: u / points.length };
}

/** Point and wall station at share `t` of the way between two stations. */
export function blend(from: SurfacePoint, to: SurfacePoint, t: number): SurfacePoint {
	return { point: from.point.clone().lerp(to.point, t), u: from.u + (to.u - from.u) * t };
}
