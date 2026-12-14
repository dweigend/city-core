/** Places stable, weighted sites on world-anchored cubic, BCC and FCC lattices. */

import { hashSeed, rng } from '../seeded-random.ts';
import type { DistrictDomain } from './district-domain.ts';
import type { Bounds, Vec3 } from './polyhedron.ts';
import { maxCellsPerZone, type SpaceInputs } from './space-options.ts';

/** Seeded generator address, position in meters and power weight in square meters. */
export interface PowerSite {
	readonly key: string;
	readonly position: Vec3;
	readonly weight: number;
}

const half = 0.5;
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
	{
		pitch,
		offset,
		organic,
		spread
	}: {
		pitch: number;
		offset: Vec3;
		organic: number;
		spread: number;
	}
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
