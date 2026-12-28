/**
 * Hybrid roof pergola: timber portals with tilted photovoltaic arrays over the outer bays, slatted
 * louvers beside them and an open sky garden in the middle of every wall.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import {
	type BaySpan,
	bayBorders,
	clamp,
	divideBays,
	type EcoContext,
	type EcoWall
} from './eco-layout.ts';
import { buildPergolaFrame, PERGOLA_BEAM, type Pergola } from './eco-roof-pergola.ts';
import type { OrganicSurface, Section } from './eco-surface.ts';

type Cover = 'solar' | 'louver' | 'open';

/** Rhythm around a drum, which has no outer bays. */
const RING_COVERS: readonly Cover[] = ['solar', 'louver', 'open', 'louver'];
/** Shares of the bays of a wall that carry arrays at either end. */
const SOLAR_SHARE = 0.25;
/** Width of a module at LOD 0 and 1; LOD 2 omits the pergola. */
const MODULE = [1.6, 4.8, Infinity] as const;
/** Distance between the slats of a louver at LOD 0 and 1. */
const SLAT_STEP = [0.32, 0.8, Infinity] as const;
const THICKNESS = 0.07;
/** Distance of every cover to its neighbors, so that it ends closed at the joints of a drum. */
const GAP = 0.03;
/** Distance between the beams and the lower edge of an array. */
const LIFT = 0.1;
/** Half width of portal beams, struts and rails. */
const HALF = 0.06;

/** Builds the frame, a portal beam on every axis and the cover of every bay. */
export function buildSolarPergola(
	context: EcoContext,
	wall: EcoWall,
	surface: OrganicSurface,
	pergola: Pergola
): void {
	const bays = divideBays(wall, context.params.bay);
	const { y1, outer, inner } = pergola;
	const top = y1 + PERGOLA_BEAM;
	const slope = Math.tan(((14 + 14 * context.params.activity) * Math.PI) / 180);
	buildPergolaFrame(context, wall, surface, pergola);
	for (const x of bayBorders(bays)) {
		const across = { y0: top - 0.02, y1: top + 0.14, z0: inner - 0.25, z1: outer + 0.25 };
		surface.wallBox(MaterialRole.timber, { x0: x - HALF, x1: x + HALF, ...across });
	}
	for (const [i, bay] of bays.entries()) {
		const cover = wall.facets > 1 ? RING_COVERS[bay.index % 4] : coverOf(i, bays.length);
		if (cover === 'solar') buildArray(surface, bay, pergola, slope);
		if (cover === 'louver') buildLouver(surface, bay, pergola);
	}
}

/** Arrays at both ends, a louver beside them and the open garden between. */
function coverOf(index: number, count: number): Cover {
	const edge = Math.min(index, count - 1 - index);
	const solar = clamp(Math.floor(count * SOLAR_SHARE), 1, 3);
	if (edge < solar) return 'solar';
	return edge === solar && count > 3 ? 'louver' : 'open';
}

/** Modules that rise from the outer beam to a rail on struts above the inner beam. */
function buildArray(
	surface: OrganicSurface,
	{ x0, x1, width }: BaySpan,
	{ y1, outer, inner }: Pergola,
	slope: number
): void {
	const { spandrel, timber } = MaterialRole;
	const [front, back] = [outer + 0.3, inner - 0.2];
	const low = y1 + PERGOLA_BEAM + LIFT;
	const heightAt = (z: number) => low + (front - z) * slope;
	const ridge = heightAt(inner);
	surface.paint(0.5, 0.1, 0.95);
	const rail = { y0: ridge - 0.12, y1: ridge + 0.01, z0: inner - HALF, z1: inner + HALF };
	surface.wallBox(timber, { x0: x0 + GAP, x1: x1 - GAP, ...rail });
	for (const x of [x0 + GAP + HALF, x1 - GAP - HALF]) {
		const strut = { y0: y1 + PERGOLA_BEAM - 0.02, y1: ridge - 0.1, z0: rail.z0, z1: rail.z1 };
		surface.wallBox(timber, { x0: x - HALF, x1: x + HALF, ...strut });
	}
	const module: Section = [
		[back, heightAt(back)],
		[front, low],
		[front, low + THICKNESS],
		[back, heightAt(back) + THICKNESS]
	];
	const count = Math.max(1, Math.round(width / MODULE[surface.lod]));
	const step = width / count;
	for (let i = 0; i < count; i++) {
		const columns = [x0 + i * step + GAP, x0 + (i + 1) * step - GAP];
		surface.paint(((i * 3) % 7) / 7, 0.92, 0.96);
		surface.sweep(spandrel, columns, () => module);
	}
}

/** Tilted slats along the wall that rest on the portal beams. */
function buildLouver(
	surface: OrganicSurface,
	{ x0, x1 }: BaySpan,
	{ y1, outer, inner }: Pergola
): void {
	const count = Math.max(2, Math.round((outer - inner) / SLAT_STEP[surface.lod]));
	const y = y1 + PERGOLA_BEAM + 0.13;
	surface.paint(0.62, 0.1, 0.95);
	for (let i = 0; i < count; i++) {
		const z = inner + ((outer - inner) * (i + 0.5)) / count;
		surface.sweep(MaterialRole.timber, [x0 + GAP, x1 - GAP], () => [
			[z - 0.09, y + 0.09],
			[z + 0.07, y],
			[z + 0.09, y + 0.03],
			[z - 0.07, y + 0.12]
		]);
	}
}
