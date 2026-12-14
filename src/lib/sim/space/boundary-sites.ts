/** Expresses the Grid seam potentials as fixed power sites within each convex prism. */

import { distance, dot, midpoint, type Point, subtract } from '../grid/planar-geometry.ts';
import type { DistrictPart } from './district-domain.ts';
import { planeTolerance } from './polyhedron.ts';
import type { PowerSite } from './power-sites.ts';

const bayDepthRatio = 0.4;
const weightMarginRatio = 0.01;
const halfway = 0.5;

/** Builds one virtual generator per atomic Grid seam edge, with a common inward slope. */
export function boundarySites(
	part: DistrictPart,
	sites: readonly PowerSite[],
	cellSize: number
): PowerSite[] {
	const edges = part.planes.flatMap(({ seam, normal }) => (seam ? [{ ...seam, normal }] : []));
	if (!edges.length) return [];
	const [, low, , , high] = part.bounds;
	const halfHeight = (high - low) * halfway;
	const weight = sites.reduce((max, site) => Math.max(max, Math.abs(site.weight)), 0);
	const bias = weight + halfHeight ** 2 + weightMarginRatio * cellSize ** 2;
	const endpoints = edges.flatMap(({ edge }) => edge);
	const slope = edges.reduce(
		(max, { edge: [a, b], normal }) =>
			Math.max(
				max,
				edgeSlope(
					a,
					b,
					normal,
					endpoints,
					(bias + weight + (distance(a, b) * halfway) ** 2) / (bayDepthRatio * cellSize)
				)
			),
		0
	);
	return edges.map(({ index, edge: [a, b], normal }) => {
		const [x, z] = midpoint(a, b);
		const shift = slope * halfway;
		// Completing the square moves the site outward by K/2 and adds (K/2)² to its weight.
		return {
			key: `seam:${index}`,
			position: [x + shift * normal[0], low + halfHeight, z + shift * normal[1]],
			weight: shift ** 2 + (distance(a, b) * halfway) ** 2 + bias
		};
	});
}

function edgeSlope(
	a: Point,
	b: Point,
	outward: Point,
	endpoints: readonly Point[],
	depthSlope: number
): number {
	return endpoints.reduce((slope, point) => {
		const fromStart = subtract(point, a);
		const inward = -dot(outward, fromStart);
		if (inward <= planeTolerance) return slope;
		return Math.max(slope, -dot(fromStart, subtract(point, b)) / inward);
	}, depthSlope);
}
