/**
 * Closed thermal envelope of a tier: caps, party walls and walls with floor-aligned windows.
 *
 * Caps and party walls lie in the planes of the Envelope. Dressed walls may retreat by `inset`;
 * floor, soffit and free ends of that recess are closed.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import {
	type BaySpan,
	clamp,
	divideBays,
	type EcoContext,
	type EcoTier,
	type EcoWall,
	rollOf,
	type StoreyBand
} from './eco-layout.ts';
import { fillRing } from './eco-ring-cap.ts';
import { type OrganicSurface, type WallSurfaces, wallSurfaces } from './eco-surface.ts';

/** Part of a wall that is closed by the thermal envelope, in tier-local meters. */
export interface ThermalZone {
	readonly y0: number;
	readonly y1: number;
	/** Distance of the thermal wall behind the Envelope plane. */
	readonly inset: number;
	/** Storeys with windows; an empty list leaves the wall blind. */
	readonly storeys: readonly StoreyBand[];
	/** Opaque share in `[0, 1]`; defaults to `params.solid`. */
	readonly solid?: number;
	/** Height of the sill above the floor; by default it follows `solid`. */
	readonly sill?: number;
}

/** Window rectangle on the thermal wall. */
interface Opening {
	readonly key: string;
	readonly isOwned: boolean;
	readonly x0: number;
	readonly x1: number;
}

/** Glazing plane behind the thermal wall. */
const REVEAL = 0.16;
/** Lintel and floor slab above a window. */
const HEAD = 0.35;
const MULLION = 0.05;
/** Slab edge that carries the roof above a recessed wall. */
const FASCIA = 0.25;
const FALLBACK_INSET = 0.3;

/** Closes ground and roof of a tier and all its party walls. */
export function buildTierCaps(ctx: EcoContext, tier: EcoTier): void {
	const { ring, bottomY, topY } = tier.volume;
	const role = tier.isCovered ? MaterialRole.trim : MaterialRole.roof;
	Object.assign(ctx.opaque, { drift: 0.5, phase: 0, visibility: 0.95 });
	fillRing(ctx.opaque, ring, { role, y: topY, isUp: true });
	fillRing(ctx.opaque, ring, { role: MaterialRole.plinth, y: bottomY, isUp: false });
	for (const wall of tier.walls) {
		if (!wall.isParty) continue;
		const { opaque } = wallSurfaces(ctx, wall);
		opaque.panel(MaterialRole.wall, 0, wall.width, 0, wall.height, 0);
	}
}

/** Neutral facade used until a system has its own builder: recessed windows below a slab edge. */
export function buildEcoShell(ctx: EcoContext, tier: EcoTier): void {
	const y1 = tier.height - FASCIA;
	for (const wall of tier.dressed) {
		buildThermalWall(ctx, tier, wall, {
			y0: tier.facadeY0,
			y1,
			inset: Math.min(FALLBACK_INSET, tier.inReach / 2),
			storeys: tier.facadeStoreys
		});
		const { opaque } = wallSurfaces(ctx, wall);
		opaque.paint(0.5, 0.1, 0.95);
		opaque.panel(MaterialRole.trim, 0, wall.width, y1, tier.height, 0);
	}
}

/** Builds one thermal wall with its recess and windows, or procedural cells at LOD 2. */
export function buildThermalWall(
	ctx: EcoContext,
	tier: EcoTier,
	wall: EcoWall,
	zone: ThermalZone
): void {
	const { y0, y1, inset } = zone;
	const surfaces = wallSurfaces(ctx, wall);
	const { opaque } = surfaces;
	opaque.paint(0.5, 0.1, 0.8);
	if (inset > 0) {
		const recess = [
			[0, y0],
			[-inset, y0],
			[-inset, y1],
			[0, y1]
		] as const;
		const roles = [MaterialRole.trim, null, MaterialRole.trim];
		opaque.sweep(roles, [0, wall.width], () => recess);
	}
	if (ctx.lod === 2) buildCells(ctx, wall, opaque, zone);
	else buildWindows(ctx, tier, surfaces, zone);
}

/** One procedural cell per bay and storey; `matMeta.z` holds `0.35 * solid` for the shader. */
function buildCells(
	{ params, opaque: mesh }: EcoContext,
	wall: EcoWall,
	surface: OrganicSurface,
	{ y0, y1, inset, storeys, solid = params.solid }: ThermalZone
): void {
	const [first] = divideBays(wall, params.bay);
	const cell = (x: number) => first.index + (x - first.x0) / first.width;
	surface.paint(0.5, 0.35 * solid, 0.85);
	let y = y0;
	for (const storey of storeys) {
		const top = Math.min(storey.y1, y1);
		surface.panel(MaterialRole.distant, 0, wall.width, y, top, -inset);
		mesh.cells(cell(0), cell(wall.width), storey.index);
		y = top;
	}
	surface.panel(MaterialRole.wall, 0, wall.width, y, y1, -inset);
}

/** Wall face as full strips between the window rows and piers between the windows. */
function buildWindows(
	ctx: EcoContext,
	tier: EcoTier,
	surfaces: WallSurfaces,
	zone: ThermalZone
): void {
	const { solid = ctx.params.solid, sill = 0.1 + 0.8 * solid, y1, inset, storeys } = zone;
	const { opaque } = surfaces;
	const { wall } = opaque;
	const openings = divideBays(wall, ctx.params.bay).map((bay) => openingOf(bay, solid));
	const glazed = storeys.filter(({ isGlazed }) => isGlazed);
	ctx.counters.openings += glazed.length * openings.filter(({ isOwned }) => isOwned).length;
	let y = zone.y0;
	for (const storey of glazed) {
		const row = { ...storey, y0: storey.y0 + sill, y1: Math.min(storey.y1, y1 + 0.05) - HEAD };
		opaque.paint(0.5, 0.1, 0.85);
		opaque.panel(MaterialRole.wall, 0, wall.width, y, row.y0, -inset);
		let x = Math.min(0, openings[0].x0);
		for (const opening of openings) {
			opaque.panel(MaterialRole.wall, x, opening.x0, row.y0, row.y1, -inset);
			x = opening.x1;
		}
		opaque.panel(MaterialRole.wall, x, Math.max(x, wall.width), row.y0, row.y1, -inset);
		for (const opening of openings) {
			buildWindow(tier, surfaces, opening, row, -inset);
		}
		y = row.y1;
	}
	opaque.paint(0.5, 0.1, 0.85);
	opaque.panel(MaterialRole.wall, 0, wall.width, y, y1, -inset);
}

function openingOf({ key, isOwned, x, width }: BaySpan, solid: number): Opening {
	const half = (width * clamp(1.15 * (1 - solid), 0.2, 0.86)) / 2;
	return { key, isOwned, x0: x - half, x1: x + half };
}

/** Reveal, pane and central mullion of one window. */
function buildWindow(
	tier: EcoTier,
	{ opaque, glass }: WallSurfaces,
	{ key, x0, x1 }: Opening,
	{ index, y0, y1 }: StoreyBand,
	z: number
): void {
	const pane = z - REVEAL;
	const frame = (depth: number) =>
		[
			[x0, y0, depth],
			[x1, y0, depth],
			[x1, y1, depth],
			[x0, y1, depth],
			[x0, y0, depth]
		] as const;
	opaque.paint(0.5, 0.1, 0.65);
	opaque.loft(MaterialRole.trim, [frame(z), frame(pane)], true);
	glass.paint(rollOf(tier, 'window', `${key}/${index}`), 0.2, 0.75);
	glass.panel(MaterialRole.glass, x0, x1, y0, y1, pane);
	if (opaque.lod > 0) return;
	const x = (x0 + x1) / 2;
	const [left, right] = [x - MULLION / 2, x + MULLION / 2];
	const bar = { x0: left, x1: right, y0, y1, z0: pane - MULLION, z1: pane + MULLION };
	opaque.wallBox(MaterialRole.timber, bar);
}
