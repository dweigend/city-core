/** Places stable, weighted sites on world-anchored cubic, BCC and FCC lattices and fixed seam sites. */

import { distance, dot, midpoint, type Point, subtract } from '../grid/planar-geometry.ts';
import { hashSeed, rng } from '../seeded-random.ts';
import type { DistrictDomain, DistrictPart } from './district-domain.ts';
import { type Bounds, planeTolerance, type Vec3 } from './polyhedron.ts';
import { maxCellsPerZone, type SpaceInputs } from './space-options.ts';

/** Seeded generator address, position in meters and power weight in square meters. */
export interface PowerSite {
	readonly key: string;
	readonly position: Vec3;
	readonly weight: number;
}

const half = 0.5;
const bayDepthRatio = 0.4;
const weightMarginRatio = 0.01;
const lattice = {
	voronoi3d: { spacing: 1, offsets: [[0, 0, 0]] },
	bcc: {
		spacing: Math.cbrt(2),
		offsets: [
			[0, 0, 0],
			[half, half, half]
		]
	},
	fcc: {
		spacing: Math.cbrt(4),
		offsets: [
			[0, 0, 0],
			[half, half, 0],
			[half, 0, half],
			[0, half, half]
		]
	}
} as const;

interface LatticeSettings {
	readonly pitch: number;
	readonly offset: Vec3;
	readonly organic: number;
	readonly spread: number;
}

/** Enumerates every lattice bucket whose jitter can reach the district window. */
export function buildPowerSites(
	domain: DistrictDomain,
	options: SpaceInputs,
	seed: number
): PowerSite[] {
	const { pattern, cellSize, organic, weightSpread } = options;
	if (pattern === 'stack') throw new RangeError('Power sites require a volumetric pattern');
	const { spacing, offsets } = lattice[pattern];
	const pitch = cellSize * spacing;
	const { first, countX, countY, total } = latticeWindow(
		domain.bounds,
		pitch,
		organic * half,
		offsets.length
	);
	const spread = (cellSize * Math.sqrt(weightSpread)) ** 2;
	if (!Number.isFinite(spread))
		throw new RangeError('cellSize and weightSpread exceed the power weight range');
	const settings = { pitch, organic, spread };
	const sites: PowerSite[] = [];
	const districtSeed = hashSeed(seed, pattern, domain.key);
	for (let i = 0; i < total; i++) {
		const sub = i % offsets.length;
		const index = Math.floor(i / offsets.length);
		const x = first[0] + (index % countX);
		const y = first[1] + (Math.floor(index / countX) % countY);
		const z = first[2] + Math.floor(index / (countX * countY));
		const site = placeSite(districtSeed, [x, y, z], sub, { ...settings, offset: offsets[sub] });
		if (insideWindow(domain, site.position)) sites.push(site);
		if (sites.length > maxCellsPerZone) throw tooManyCells(domain.key);
	}
	if (!sites.length)
		throw new RangeError(`cellSize generated zero sites in district "${domain.key}"`);
	return sites;
}

/** Reports an overflow before packing a partial zone. */
export function tooManyCells(district: string): RangeError {
	return new RangeError(`District "${district}" exceeds maxCellsPerZone (${maxCellsPerZone})`);
}

/** Builds one virtual generator per atomic Grid seam edge, with a common inward slope. */
export function boundarySites(
	part: DistrictPart,
	sites: readonly PowerSite[],
	cellSize: number
): PowerSite[] {
	const edges = part.planes.flatMap(({ seam, normal }) => (seam ? [{ ...seam, normal }] : []));
	if (!edges.length) return [];
	const [, low, , , high] = part.bounds;
	const halfHeight = (high - low) * half;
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
					(bias + weight + (distance(a, b) * half) ** 2) / (bayDepthRatio * cellSize)
				)
			),
		0
	);
	return edges.map(({ index, edge: [a, b], normal }) => {
		const [x, z] = midpoint(a, b);
		const shift = slope * half;
		// Completing the square moves the site outward by K/2 and adds (K/2)² to its weight.
		return {
			key: `seam:${index}`,
			position: [x + shift * normal[0], low + halfHeight, z + shift * normal[1]],
			weight: shift ** 2 + (distance(a, b) * half) ** 2 + bias
		};
	});
}

function latticeWindow(bounds: Bounds, pitch: number, jitter: number, subCount: number) {
	const [minX, minY, minZ, maxX, maxY, maxZ] = bounds;
	const firstIndex = (value: number) => Math.floor(value / pitch - jitter);
	const first: Vec3 = [firstIndex(minX), firstIndex(minY), firstIndex(minZ)];
	const [countX, countY, countZ] = [maxX, maxY, maxZ].map(
		(value, axis) => Math.floor(value / pitch + jitter) - first[axis] + 1
	);
	const total = countX * countY * countZ * subCount;
	if (!first.every(Number.isSafeInteger) || !Number.isSafeInteger(total))
		throw new RangeError('cellSize and district bounds exceed the lattice index range');
	return { first, countX, countY, total };
}

function placeSite(
	seed: number,
	[x, y, z]: Vec3,
	sub: number,
	{ pitch, offset, organic, spread }: LatticeSettings
): PowerSite {
	const key = `${x}:${y}:${z}:${sub}`;
	const rngForSite = rng(hashSeed(seed, 'site', key));
	const coordinate = (index: number, phase: number) =>
		(index + phase + (rngForSite() - half) * organic) * pitch;
	return {
		key,
		position: [coordinate(x, offset[0]), coordinate(y, offset[1]), coordinate(z, offset[2])],
		weight: (rngForSite() - half) * spread
	};
}

function insideWindow(domain: DistrictDomain, [x, y, z]: Vec3): boolean {
	const [minX, minY, minZ, maxX, maxY, maxZ] = domain.bounds;
	return (
		x >= minX &&
		x <= maxX &&
		z >= minZ &&
		z <= maxZ &&
		y >= minY &&
		y <= maxY &&
		domain.contains(x, z)
	);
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
