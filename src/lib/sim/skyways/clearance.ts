/**
 * Consolidated SAT prism-vs-tier, water, terrain, street-headroom, and Space ceiling checker.
 * Shared by routing, adapters, patch sizing, and full-plan auditing so every surface obeys one truth.
 */

import type { BuildingTier } from '../city/massing.ts';
import type { LinkReason, Section, Vec2, Vec3 } from '../ports.ts';
import { sampleGround } from '../terrain/waterline.ts';
import {
	boxesOverlap,
	polyBounds,
	polygonsOverlap,
	type Rect2,
	type StreetStrip,
	samplePolygonPoints,
	sectionQuad
} from './clearance-geometry.ts';
import type { ClearanceWorld } from './clearance-world.ts';
import type { FootprintIndex } from './footprint-index.ts';

/** Options controlling one prism or ribbon clearance test. */
export interface ClearanceCheckOptions {
	readonly thickness: number;
	readonly headroom: number;
	readonly allowGroundTouch?: boolean;
	readonly startIgnoreUnit?: string;
	readonly endIgnoreUnit?: string;
	readonly ignoreUnits?: ReadonlySet<string>;
}

const limits = {
	minStreetHeadroom: 2.6,
	terrainClear: 0.15,
	groundSink: 0.04,
	satEpsilon: 1e-6
} as const;

/** Verifies every segment prism of a Section[] run against water, buildings, terrain, and streets. */
export function checkSectionsClear(
	world: ClearanceWorld,
	sections: readonly Section[],
	options: ClearanceCheckOptions
): LinkReason | null {
	for (let i = 1; i < sections.length; i++) {
		const quad = sectionQuad(sections[i - 1], sections[i]);
		const lowY = Math.min(sections[i - 1].point[1], sections[i].point[1]) - options.thickness;
		const highY = Math.max(sections[i - 1].point[1], sections[i].point[1]) + options.headroom;
		const hit = checkPolygonClear(
			world,
			quad,
			lowY,
			highY,
			options,
			segmentIgnore(i, sections.length - 1, options)
		);
		if (hit) return hit;
	}
	return null;
}

/** Verifies every cell of a 3D Vec3[][] Patch grid with the same consolidated SAT checker. */
export function checkPatchClear(
	world: ClearanceWorld,
	grid: readonly (readonly Vec3[])[],
	options: ClearanceCheckOptions
): LinkReason | null {
	for (let row = 1; row < grid.length; row++) {
		const hit = checkPatchRow(world, grid[row - 1], grid[row], options);
		if (hit) return hit;
	}
	return null;
}

/** Verifies one 2D convex polygon prism [lowY, highY] against water, terrain, tiers, and streets. */
export function checkPolygonClear(
	world: ClearanceWorld,
	polygon: readonly Vec2[],
	lowY: number,
	highY: number,
	options: ClearanceCheckOptions,
	ignoreUnits = options.ignoreUnits
): LinkReason | null {
	const box = polyBounds(polygon);
	const span = Math.max(
		Math.abs(box.minX),
		Math.abs(box.maxX),
		Math.abs(box.minZ),
		Math.abs(box.maxZ)
	);
	if (span > world.halfWorld) return 'terrain';
	const surfaceHit = checkSurface(world, polygon, lowY, highY, !!options.allowGroundTouch);
	if (surfaceHit) return surfaceHit;
	const hitsBuilding = world.tiers.some(
		box,
		({ unit, tier }) => !ignoreUnits?.has(unit) && tierOverlap(tier, polygon, box, lowY, highY)
	);
	if (hitsBuilding) return 'building';
	if (options.allowGroundTouch) return null;
	return hitsAnyStreet(world.streets, polygon, box, lowY, options.headroom)
		? 'street-clearance'
		: null;
}

function checkPatchRow(
	world: ClearanceWorld,
	prev: readonly Vec3[],
	next: readonly Vec3[],
	options: ClearanceCheckOptions
): LinkReason | null {
	const cols = Math.min(prev.length, next.length);
	for (let col = 1; col < cols; col++) {
		const [v0, v1, v2, v3] = [prev[col - 1], prev[col], next[col], next[col - 1]];
		const quad: Vec2[] = [
			[v0[0], v0[2]],
			[v1[0], v1[2]],
			[v2[0], v2[2]],
			[v3[0], v3[2]]
		];
		const lowY = Math.min(v0[1], v1[1], v2[1], v3[1]) - options.thickness;
		const highY = Math.max(v0[1], v1[1], v2[1], v3[1]) + options.headroom;
		const hit = checkPolygonClear(world, quad, lowY, highY, options);
		if (hit) return hit;
	}
	return null;
}

function checkSurface(
	world: ClearanceWorld,
	polygon: readonly Vec2[],
	lowY: number,
	highY: number,
	allowGroundTouch: boolean
): LinkReason | null {
	for (const pt of samplePolygonPoints(polygon)) {
		const ground = sampleGround(world.surface, pt);
		if (ground.gap < 0) return 'water';
		const floor = allowGroundTouch
			? ground.height - limits.groundSink
			: ground.height + limits.terrainClear;
		if (lowY < floor) return 'terrain';
		const ceiling = world.space?.ceilingAt(pt[0], pt[1]);
		if (ceiling !== undefined && highY > ceiling) return 'building';
	}
	return null;
}

function tierOverlap(
	tier: BuildingTier,
	polygon: readonly Vec2[],
	box: Rect2,
	lowY: number,
	highY: number
): boolean {
	if (tier.bottomY >= highY || tier.topY <= lowY + limits.satEpsilon) return false;
	return boxesOverlap(tier, box) && polygonsOverlap(polygon, tier.ring);
}

function hitsAnyStreet(
	streets: FootprintIndex<StreetStrip>,
	polygon: readonly Vec2[],
	box: Rect2,
	lowY: number,
	headroom: number
): boolean {
	const required = Math.max(limits.minStreetHeadroom, headroom);
	return streets.some(
		box,
		(street) =>
			lowY < street.topY + required &&
			boxesOverlap(street, box) &&
			polygonsOverlap(polygon, street.quad)
	);
}

function segmentIgnore(
	segmentIndex: number,
	lastSegment: number,
	options: ClearanceCheckOptions
): ReadonlySet<string> | undefined {
	if (options.ignoreUnits) return options.ignoreUnits;
	const units: string[] = [];
	if (segmentIndex === 1 && options.startIgnoreUnit) units.push(options.startIgnoreUnit);
	if (segmentIndex === lastSegment && options.endIgnoreUnit) units.push(options.endIgnoreUnit);
	return units.length ? new Set(units) : undefined;
}
