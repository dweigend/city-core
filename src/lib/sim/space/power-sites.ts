/** Emits world-anchored volumetric lattice sites and budgets the output before clipping. */

import { Box3 } from 'three/src/math/Box3.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { locateCell } from '../grid/cell-lookup.ts';
import { type GridMesh, POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { meshSides } from '../grid/mesh-boundary.ts';
import { hashSeed, rng } from '../seeded-random.ts';
import { sampleGround } from './floor-slices.ts';
import type { Bounds, Vec3 } from './polyhedron.ts';
import { maxCellsPerZone, type SpaceInputs } from './space-options.ts';

/** Seeded generator address, position in meters and power weight in square meters. */
export interface PowerSite {
	readonly key: string;
	readonly position: Vec3;
	readonly weight: number;
	readonly void?: true;
}

/** One occupied volumetric district and its terrain-relative caps in meters. */
export interface PowerZone {
	readonly district: number;
	readonly key: string;
	readonly bounds: Bounds;
	readonly options: SpaceInputs & { readonly seed: number };
}

/** A generator that owns cells and carries its district through global relaxation. */
export interface LiveSite extends PowerSite {
	readonly zone: PowerZone;
	readonly ground: number;
	readonly priority: number;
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

/** Finds the bounds of each occupied volumetric district from the surviving mesh. */
export function readPowerZones(
	mesh: GridMesh,
	zones: ReadonlyMap<number, PowerZone['options']>
): PowerZone[] {
	const districts = new Map<number, Box3>();
	const point = new Vector3();
	for (const { cell, start } of meshSides(mesh)) {
		const district = mesh.district[cell];
		const options = zones.get(district);
		if (!options || options.pattern === 'stack') continue;
		const extent = districts.get(district) ?? new Box3();
		extent.expandByPoint(point.fromArray(mesh.position, start * POSITION_STRIDE));
		districts.set(district, extent);
	}
	return Array.from(zones).flatMap(([district, options]) => {
		const extent = districts.get(district);
		if (!extent) return [];
		extent.min.y -= options.depth;
		extent.max.y += options.height;
		const bounds: Bounds = [...extent.min.toArray(), ...extent.max.toArray()];
		return [{ district, key: mesh.districtKeys[district], bounds, options }];
	});
}

/** Enumerates every lattice bucket whose jitter can reach the district window. */
export function buildPowerSites(mesh: GridMesh, zone: PowerZone): LiveSite[] {
	const { pattern, cellSize, organic, weightSpread, seed } = zone.options;
	if (pattern === 'stack') throw new RangeError('Power sites require a volumetric pattern');
	const { spacing, offsets } = lattice[pattern];
	const pitch = cellSize * spacing;
	const window = latticeWindow(zone.bounds, pitch, organic * half, offsets.length);
	const spread = (cellSize * Math.sqrt(weightSpread)) ** 2;
	if (!Number.isFinite(spread))
		throw new RangeError('cellSize and weightSpread exceed the power weight range');
	const districtSeed = hashSeed(seed, pattern, zone.key);
	const settings = { pitch, organic, spread, districtSeed, offsets };
	const limit = siteBudget(zone);
	const sites: LiveSite[] = [];
	for (let i = 0; i < window.total; i++) {
		const site = placeSite(i, window, settings, zone);
		const ground = siteGround(mesh, zone, site.position);
		if (ground === undefined) continue;
		sites.push({ ...site, ground, zone });
		if (sites.length > limit) throw tooManyCells(zone.key);
	}
	if (!sites.length)
		throw new RangeError(`cellSize generated zero sites in district "${zone.key}"`);
	return sites;
}

/** Reports an overflow before packing a partial zone. */
export function tooManyCells(district: string): RangeError {
	return new RangeError(`District "${district}" exceeds maxCellsPerZone (${maxCellsPerZone})`);
}

function siteBudget({ bounds: [, low, , , high], options }: PowerZone): number {
	if (!options.sliceFloors) return maxCellsPerZone;
	const { cellSize, floorHeight } = options;
	const intervals = Math.ceil(high / floorHeight) - Math.floor(low / floorHeight);
	const estimatedSlices = Math.min(intervals, Math.ceil((2 * cellSize) / floorHeight) + 1);
	return maxCellsPerZone / estimatedSlices;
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

interface LatticeSettings {
	readonly pitch: number;
	readonly organic: number;
	readonly spread: number;
	readonly districtSeed: number;
	readonly offsets: readonly Vec3[];
}

function placeSite(
	i: number,
	{ first, countX, countY }: ReturnType<typeof latticeWindow>,
	{ pitch, organic, spread, districtSeed, offsets }: LatticeSettings,
	{ key: district }: PowerZone
): Omit<LiveSite, 'ground' | 'zone'> {
	const sub = i % offsets.length;
	const index = Math.floor(i / offsets.length);
	const x = first[0] + (index % countX);
	const y = first[1] + (Math.floor(index / countX) % countY);
	const z = first[2] + Math.floor(index / (countX * countY));
	const localKey = `${x}:${y}:${z}:${sub}`;
	const priority = hashSeed(districtSeed, 'site', localKey);
	const random = rng(priority);
	const coordinate = (index: number, offset: number) =>
		(index + offset + (random() - half) * organic) * pitch;
	const [offsetX, offsetY, offsetZ] = offsets[sub];
	return {
		key: `${district}/${localKey}`,
		position: [coordinate(x, offsetX), coordinate(y, offsetY), coordinate(z, offsetZ)],
		weight: (random() - half) * spread,
		priority
	};
}

function siteGround(
	mesh: GridMesh,
	{ bounds: [, low, , , high], district, options }: PowerZone,
	[x, y, z]: Vec3
): number | undefined {
	if (y < low || y > high) return undefined;
	const column = locateCell(mesh, x, z);
	if (mesh.district[column] !== district) return undefined;
	const ground = sampleGround(mesh, column, x, z);
	if (ground === undefined || y < ground - options.depth || y > ground + options.height)
		return undefined;
	return ground;
}
