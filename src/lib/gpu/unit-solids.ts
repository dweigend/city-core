/**
 * Builds static stepped CPU unit solids and optional directional port plates on TriangleBatch.
 * Used when City.massing is active so CPU tier elevations replace renderer-only blockHeight (A7);
 * port visibility is toggled live via cityStyle.ports without rebuilding GPU buffers (A8).
 */

import { attribute } from 'three/tsl';
import { MeshStandardNodeMaterial, ShapeUtils, Vector2 } from 'three/webgpu';
import type { BuildingTier, CityUnit } from '../sim/city/massing.ts';
import { edges, type Point, type Ring } from '../sim/grid/planar-geometry.ts';
import type { Port, PortKind } from '../sim/ports.ts';
import type { FlowView } from './flow-view.ts';
import { pigment, type Triangles } from './triangle-batch.ts';

const unitPalette = {
	skirt: 0.5,
	baseWall: pigment(0xcfcac1),
	upperWall: pigment(0xbcc6cc),
	towerWall: pigment(0xb7c2d0),
	terrace: pigment(0x7ca679),
	roof: pigment(0x91b08e),
	lowRoof: pigment(0xd4d0c8)
} as const;

const portPalette: Record<PortKind, number> = {
	door: pigment(0x2f6cb5),
	deck: pigment(0x3a9258),
	roof: pigment(0x5ea84f),
	ground: pigment(0xc7562d),
	core: pigment(0x8852a8)
};

/** Building and port records, addressed by block index. */
export interface BuildingSolids {
	readonly units: Map<number, Triangles>;
	/** Street ports follow under the first index after the last block. */
	readonly ports: Map<number, Triangles>;
}

/** Packs one record per requested block, so a local edit rewrites only its own blocks. */
export function buildingSolids(
	{ city, plan, blocks }: FlowView,
	cells: Iterable<number>
): BuildingSolids {
	const units = new Map<number, Triangles>();
	const ports = new Map<number, Triangles>();
	for (const cell of cells) {
		units.set(cell, emptyRecord());
		ports.set(cell, emptyRecord());
	}
	const portsByUnit = new Map<string, Triangles | undefined>();
	for (const unit of city?.units ?? []) {
		const record = units.get(unit.cell);
		if (record) emitUnit(record, unit);
		portsByUnit.set(unit.key, ports.get(unit.cell));
	}
	for (const port of city?.ports ?? []) {
		const record = portsByUnit.get(port.unit);
		if (record) emitPort(record, port);
	}
	const street = emptyRecord();
	for (const port of plan.ports) emitPort(street, port);
	ports.set(blocks.length, street);
	return { units, ports };
}

/** Emits one directional docking plate for a single Port (or vertical core marker). */
export function portSolid(port: Port): Triangles {
	const record = emptyRecord();
	emitPort(record, port);
	return record;
}

/** Shared flat-shaded material for CPU massing units and port plates. */
export function unitMaterial(): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({ flatShading: true, roughness: 1, fog: false });
	material.colorNode = attribute('paint', 'vec4').rgb;
	return material;
}

function emptyRecord(): Triangles {
	return { positions: [], paint: [] };
}

function emitPort(record: Triangles, port: Port): void {
	const color = portPalette[port.kind];
	if (port.kind === 'core') emitCoreMarker(record, port, color);
	else emitDirectionalPlate(record, port, color);
}

/** Emits all stepped tiers at their exact world elevations. */
function emitUnit(record: Triangles, unit: CityUnit): void {
	for (const tier of unit.tiers) emitTier(record, unit, tier);
}

function emitTier(record: Triangles, unit: CityUnit, tier: BuildingTier): void {
	const wallColor = tierWallColor(unit, tier);
	const topColor = tierTopColor(unit, tier);
	const low = tier.tierIndex === 0 ? tier.bottomY - unitPalette.skirt : tier.bottomY;
	emitWalls(record, tier.ring, low, tier.topY, wallColor);
	emitCap(record, tier.ring, tier.topY, topColor);
}

function tierTopColor(unit: CityUnit, tier: BuildingTier): number {
	if (tier.isTerraceBase) return unitPalette.terrace;
	return unit.floors >= 5 ? unitPalette.roof : unitPalette.lowRoof;
}

function tierWallColor(unit: CityUnit, tier: BuildingTier): number {
	if (tier.tierIndex === 0) return unitPalette.baseWall;
	return unit.floors >= 8 ? unitPalette.towerWall : unitPalette.upperWall;
}

function emitWalls(record: Triangles, ring: Ring, low: number, high: number, color: number): void {
	for (const [first, last] of edges(ring)) {
		pushVertex(record, first, low, color);
		pushVertex(record, first, high, color);
		pushVertex(record, last, high, color);
		pushVertex(record, first, low, color);
		pushVertex(record, last, high, color);
		pushVertex(record, last, low, color);
	}
}

function emitCap(record: Triangles, ring: Ring, y: number, color: number): void {
	const contour = ring.map((point) => new Vector2(...point));
	for (const triangle of ShapeUtils.triangulateShape(contour, [])) {
		for (const index of triangle.reverse()) pushVertex(record, ring[index], y, color);
	}
}

function emitDirectionalPlate(record: Triangles, port: Port, color: number): void {
	const [px, py, pz] = port.point;
	const [nx, , nz] = port.normal;
	const length = Math.hypot(nx, nz) || 1;
	const outX = nx / length;
	const outZ = nz / length;
	const half = Math.min(0.9, Math.max(0.35, port.width * 0.22));
	const reach = 1.1;
	const y = py + 0.12;
	const baseLeft: Point = [px - outZ * half, pz + outX * half];
	const baseRight: Point = [px + outZ * half, pz - outX * half];
	const tipLeft: Point = [baseLeft[0] + outX * reach, baseLeft[1] + outZ * reach];
	const tipRight: Point = [baseRight[0] + outX * reach, baseRight[1] + outZ * reach];
	pushVertex(record, baseLeft, y, color);
	pushVertex(record, tipLeft, y, color);
	pushVertex(record, tipRight, y, color);
	pushVertex(record, baseLeft, y, color);
	pushVertex(record, tipRight, y, color);
	pushVertex(record, baseRight, y, color);
}

function emitCoreMarker(record: Triangles, port: Port, color: number): void {
	const [cx, py, cz] = port.point;
	const top = py + port.headroom + 0.6;
	const radius = Math.max(0.6, Math.min(1.4, port.width * 0.25));
	const diamond: Ring = [
		[cx + radius, cz],
		[cx, cz + radius],
		[cx - radius, cz],
		[cx, cz - radius]
	];
	emitCap(record, diamond, top, color);
}

function pushVertex(record: Triangles, point: Point, y: number, color: number): void {
	record.positions.push(point[0], y, point[1]);
	record.paint.push(color);
}
