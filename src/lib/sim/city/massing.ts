/**
 * Derives deterministic stepped CPU building massing from fitted CityBlock pieces.
 * Keys follow `${block.key}#${pieceIndex}` (A6), landmass IDs reuse Paths' Landmass table (T3),
 * and floor heights defer to sibling Space.floorHeight when present so elevated layers align.
 */

import {
	area,
	bounds,
	center,
	edges,
	normal,
	type Point,
	type Ring
} from '../grid/planar-geometry.ts';
import type { Landmass } from '../paths/landmasses.ts';
import { hashSeed, rng } from '../seeded-random.ts';
import { halfPlane } from './block-inset.ts';
import type { CityBlock } from './blocks.ts';
import type { CityMassingInputs } from './city-options.ts';

/** One convex horizontal slice of a stepped CPU building volume. */
export interface BuildingTier {
	readonly tierIndex: number;
	readonly ring: Ring;
	readonly minX: number;
	readonly maxX: number;
	readonly minZ: number;
	readonly maxZ: number;
	readonly bottomY: number;
	readonly topY: number;
	readonly bottomFloor: number;
	readonly topFloor: number;
	readonly isTerraceBase: boolean;
}

/** One deterministic CPU building unit derived from a built CityBlock piece. */
export interface CityUnit {
	/** Deterministic stable address `${block.key}#${pieceIndex}` (A6). */
	readonly key: string;
	readonly blockKey: string;
	readonly cell: number;
	readonly landmass: number;
	readonly groundY: number;
	readonly highGroundY: number;
	readonly groundFloor: number;
	readonly topFloor: number;
	readonly floors: number;
	readonly topY: number;
	readonly footprint: Ring;
	readonly center: Point;
	readonly tiers: readonly BuildingTier[];
	readonly coreCenter: Point;
	readonly coreRadius: number;
	readonly tags: readonly string[];
}

const minArea = 28;

/** Derives all CPU building units from built CityBlocks using stable piece keys (A6). */
export function buildCityUnits(
	blocks: readonly CityBlock[],
	lands: readonly Landmass[],
	massing: CityMassingInputs,
	seed: number,
	floorHeight: number
): readonly CityUnit[] {
	const cellLand = new Map<number, number>();
	lands.forEach((land, index) => {
		for (const cell of land.cells) cellLand.set(cell, index);
	});
	const units: CityUnit[] = [];
	for (const block of blocks) {
		if (block.role !== 'built') continue;
		const landmass = cellLand.get(block.cell) ?? 0;
		appendPieces(units, block, landmass, massing, seed, floorHeight);
	}
	return Object.freeze(units);
}

function appendPieces(
	units: CityUnit[],
	block: CityBlock,
	landmass: number,
	massing: CityMassingInputs,
	seed: number,
	floorHeight: number
): void {
	for (let i = 0; i < block.pieces.length; i++) {
		const unit = buildUnit(block, block.pieces[i], i, landmass, massing, seed, floorHeight);
		if (unit) units.push(unit);
	}
}

function buildUnit(
	block: CityBlock,
	piece: Ring,
	pieceIndex: number,
	landmass: number,
	massing: CityMassingInputs,
	seed: number,
	floorHeight: number
): CityUnit | undefined {
	if (Math.abs(area(piece)) < minArea) return undefined;
	const key = `${block.key}#${pieceIndex}`;
	const rand = rng(hashSeed(seed, 'CityUnit', key));
	const groundFloor = Math.ceil(block.high / floorHeight);
	const raw =
		massing.minFloors + Math.floor(rand() * rand() * (massing.maxFloors - massing.minFloors + 1));
	const capped =
		block.roofLimit === undefined
			? raw
			: Math.max(0, Math.min(raw, Math.floor(block.roofLimit / floorHeight) - groundFloor));
	if (capped < 1) return undefined;
	const topFloor = groundFloor + capped;
	const tiers = buildTiers(piece, block.low, groundFloor, topFloor, floorHeight, massing.setbacks);
	const topTier = tiers[tiers.length - 1];
	const span = Math.sqrt(Math.abs(area(topTier.ring)));
	const tag = capped >= 8 ? 'tower' : unitBand(capped);
	return Object.freeze({
		key,
		blockKey: block.key,
		cell: block.cell,
		landmass,
		groundY: block.low,
		highGroundY: block.high,
		groundFloor,
		topFloor,
		floors: capped,
		topY: topTier.topY,
		footprint: piece,
		center: center(piece),
		tiers: Object.freeze(tiers),
		coreCenter: center(topTier.ring),
		coreRadius: Math.max(1.2, Math.min(2.6, span * 0.14)),
		tags: Object.freeze([tag])
	});
}

function unitBand(floors: number): string {
	return floors >= 5 ? 'mid' : 'low';
}

function buildTiers(
	base: Ring,
	groundY: number,
	groundFloor: number,
	topFloor: number,
	floorHeight: number,
	setbacks: boolean
): BuildingTier[] {
	const splits = tierSplits(topFloor - groundFloor, setbacks);
	const tiers: BuildingTier[] = [];
	let ring = base;
	let floor = groundFloor;
	for (let i = 0; i < splits.length; i++) {
		const next = Math.min(topFloor, floor + splits[i]);
		if (next <= floor) break;
		const isLast = i === splits.length - 1 || next >= topFloor;
		const upper = isLast ? [] : insetTier(ring, i);
		const hasUpper = !isLast && upper.length >= 3;
		const endFloor = hasUpper ? next : topFloor;
		const { min, max } = bounds(ring);
		tiers.push(
			Object.freeze({
				tierIndex: tiers.length,
				ring,
				minX: min[0],
				maxX: max[0],
				minZ: min[1],
				maxZ: max[1],
				bottomY: tiers.length === 0 ? groundY : floor * floorHeight,
				topY: endFloor * floorHeight,
				bottomFloor: floor,
				topFloor: endFloor,
				isTerraceBase: hasUpper
			})
		);
		if (!hasUpper) break;
		ring = upper;
		floor = endFloor;
	}
	return tiers;
}

function tierSplits(floors: number, setbacks: boolean): number[] {
	if (!setbacks || floors < 6) return [floors];
	if (floors >= 10) {
		const first = Math.max(3, Math.floor(floors * 0.38));
		const second = Math.max(3, Math.floor(floors * 0.34));
		return [first, second, floors - first - second];
	}
	const first = Math.max(3, Math.floor(floors * 0.48));
	return [first, floors - first];
}

function insetTier(ring: Ring, step: number): Ring {
	const span = Math.sqrt(Math.abs(area(ring)));
	const depth = Math.max(1.8, Math.min(4.2, span * (step === 0 ? 0.14 : 0.12)));
	const shrunk = edges(ring).reduce<Ring>(
		(piece, [from, to]) => halfPlane(piece, from, normal(from, to), depth),
		ring
	);
	return shrunk.length >= 3 && Math.abs(area(shrunk)) >= minArea ? Object.freeze(shrunk) : [];
}
