/**
 * Derives dry outward-facing facade, terrace, roof, and core ports for CPU CityUnits.
 * All ports are pure A3 derivations checked against waterline.ts (T3) so no port sits over water.
 */

import {
	center,
	distance,
	dot,
	edges,
	midpoint,
	normal,
	type Point,
	subtract
} from '../grid/planar-geometry.ts';
import type { Port, PortKind } from '../ports.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround } from '../terrain/waterline.ts';
import type { BuildingTier, CityUnit } from './massing.ts';

const portLimits = {
	minEdgeLength: 3.2,
	maxPortWidth: 4,
	minPortWidth: 1.6,
	waterProbe: 0.6,
	coreMinFloors: 4,
	roofMinFloors: 3,
	doorMarginY: 0.35
} as const;

/** Derives all dry outward-facing docking ports across a set of CityUnits. */
export function buildUnitPorts(
	units: readonly CityUnit[],
	surface: TerrainSurface,
	floorHeight: number
): readonly Port[] {
	const ports: Port[] = [];
	for (const unit of units) {
		for (const tier of unit.tiers) {
			appendTierPorts(ports, unit, tier, surface, floorHeight);
		}
		appendCorePort(ports, unit, surface);
	}
	return Object.freeze(ports);
}

function appendTierPorts(
	ports: Port[],
	unit: CityUnit,
	tier: BuildingTier,
	surface: TerrainSurface,
	floorHeight: number
): void {
	const tierCenter = center(tier.ring);
	const tierEdges = edges(tier.ring);
	for (let i = 0; i < tierEdges.length; i++) {
		const [start, end] = tierEdges[i];
		const edgeLength = distance(start, end);
		if (edgeLength < portLimits.minEdgeLength) continue;
		const mid = midpoint(start, end);
		const out = outwardNormal(start, end, mid, tierCenter);
		if (isWetExterior(surface, mid, out)) continue;
		const width = Math.max(
			portLimits.minPortWidth,
			Math.min(portLimits.maxPortWidth, edgeLength * 0.45)
		);
		appendFacadeDoors(ports, unit, tier, i, mid, out, width, floorHeight);
		appendTopEdgePort(ports, unit, tier, i, mid, out, width);
	}
}

function appendFacadeDoors(
	ports: Port[],
	unit: CityUnit,
	tier: BuildingTier,
	edgeIndex: number,
	mid: Point,
	out: Point,
	width: number,
	floorHeight: number
): void {
	for (let level = tier.bottomFloor; level < tier.topFloor; level++) {
		const y = level * floorHeight;
		if (y < tier.bottomY - 0.01) continue;
		ports.push(
			makePort(
				unit,
				'door',
				`${unit.key}/door-t${tier.tierIndex}-f${level}-e${edgeIndex}`,
				level,
				[mid[0], y, mid[1]],
				[out[0], 0, out[1]],
				width,
				Math.max(2.4, floorHeight - portLimits.doorMarginY)
			)
		);
	}
}

function appendTopEdgePort(
	ports: Port[],
	unit: CityUnit,
	tier: BuildingTier,
	edgeIndex: number,
	mid: Point,
	out: Point,
	width: number
): void {
	if (tier.isTerraceBase) {
		ports.push(
			makePort(
				unit,
				'deck',
				`${unit.key}/deck-t${tier.tierIndex}-f${tier.topFloor}-e${edgeIndex}`,
				tier.topFloor,
				[mid[0], tier.topY, mid[1]],
				[out[0], 0, out[1]],
				width,
				4
			)
		);
		return;
	}
	const isRoof = tier.tierIndex === unit.tiers.length - 1;
	if (!isRoof || unit.floors < portLimits.roofMinFloors) return;
	ports.push(
		makePort(
			unit,
			'roof',
			`${unit.key}/roof-t${tier.tierIndex}-f${tier.topFloor}-e${edgeIndex}`,
			tier.topFloor,
			[mid[0], tier.topY, mid[1]],
			[out[0], 0, out[1]],
			width,
			4
		)
	);
}

function appendCorePort(ports: Port[], unit: CityUnit, surface: TerrainSurface): void {
	if (unit.floors < portLimits.coreMinFloors) return;
	const [cx, cz] = unit.coreCenter;
	if (sampleGround(surface, [cx, cz]).gap < 0) return;
	ports.push(
		makePort(
			unit,
			'core',
			`${unit.key}/core`,
			unit.groundFloor,
			[cx, unit.highGroundY, cz],
			[0, 1, 0],
			unit.coreRadius * 2,
			unit.topY - unit.highGroundY
		)
	);
}

function outwardNormal(start: Point, end: Point, mid: Point, ringCenter: Point): Point {
	const inward = normal(start, end);
	const out: Point = [-inward[0], -inward[1]];
	return dot(out, subtract(mid, ringCenter)) >= 0 ? out : inward;
}

function isWetExterior(surface: TerrainSurface, mid: Point, out: Point): boolean {
	if (sampleGround(surface, mid).gap < 0) return true;
	const probeX = mid[0] + out[0] * portLimits.waterProbe;
	const probeZ = mid[1] + out[1] * portLimits.waterProbe;
	return sampleGround(surface, [probeX, probeZ]).gap < 0;
}

function makePort(
	unit: CityUnit,
	kind: PortKind,
	key: string,
	level: number,
	point: readonly [number, number, number],
	dir: readonly [number, number, number],
	width: number,
	headroom: number
): Port {
	return Object.freeze({
		key,
		unit: unit.key,
		kind,
		level,
		point: Object.freeze(point),
		normal: Object.freeze(dir),
		width,
		headroom,
		landmass: unit.landmass,
		tags: unit.tags
	});
}
