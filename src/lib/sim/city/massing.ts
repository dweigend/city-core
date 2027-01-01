/**
 * Derives deterministic stepped CPU building massing from fitted CityBlock pieces.
 * Keys follow `${block.key}#${pieceIndex}` (A6), landmass IDs reuse Paths' Landmass table (T3),
 * and floor heights defer to sibling Space.floorHeight when present so elevated layers align.
 */

import { area, center, type Point, type Ring } from '../grid/planar-geometry.ts';
import { hashSeed, rng } from '../seeded-random.ts';
import type { CityBlock } from './blocks.ts';
import type { CityMassingInputs } from './city-options.ts';
import { type BuildingTier, buildTiers, minArea } from './stepped-volume.ts';

export type { BuildingTier } from './stepped-volume.ts';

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

const noUnits: readonly CityUnit[] = Object.freeze([]);

/** Inputs shared by all units of one City. */
export interface MassingRules extends CityMassingInputs {
	readonly seed: number;
	/** Resolved spacing of the shared floor planes in meters. */
	readonly floorHeight: number;
}

/** Derives the units of one built block, keyed by its stable piece order (A6). */
export function buildBlockUnits(
	block: CityBlock,
	landmass: number,
	rules: MassingRules
): readonly CityUnit[] {
	if (block.role !== 'built') return noUnits;
	return block.pieces.flatMap((piece, i) => buildUnit(block, piece, i, landmass, rules) ?? []);
}

function buildUnit(
	block: CityBlock,
	piece: Ring,
	pieceIndex: number,
	landmass: number,
	{ seed, floorHeight, minFloors, maxFloors, setbacks }: MassingRules
): CityUnit | undefined {
	if (Math.abs(area(piece)) < minArea) return undefined;
	const key = `${block.key}#${pieceIndex}`;
	const rand = rng(hashSeed(seed, 'CityUnit', key));
	const groundFloor = Math.ceil(block.high / floorHeight);
	const raw = minFloors + Math.floor(rand() * rand() * (maxFloors - minFloors + 1));
	const capped =
		block.roofLimit === undefined
			? raw
			: Math.max(0, Math.min(raw, Math.floor(block.roofLimit / floorHeight) - groundFloor));
	if (capped < 1) return undefined;
	const topFloor = groundFloor + capped;
	const levels = { groundY: block.low, groundFloor, topFloor };
	const tiers = buildTiers(piece, { ...levels, floorHeight, setbacks });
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
		tiers,
		coreCenter: center(topTier.ring),
		coreRadius: Math.max(1.2, Math.min(2.6, span * 0.14)),
		tags: Object.freeze([tag])
	});
}

function unitBand(floors: number): string {
	return floors >= 5 ? 'mid' : 'low';
}
