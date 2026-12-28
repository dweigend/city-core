/** Barrel that projects outward: a round loggia with rim, floor, bulging glass rail and glazing. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { buildFacet } from '../core/eco-member.ts';
import type { WallSurfaces } from '../core/eco-surface.ts';
import {
	buildBands,
	buildWovenShell,
	chordAt,
	type Hoop,
	hoopPoints,
	squared,
	WEAVE
} from './bamboo-tubes-barrel.ts';

/** Forward barrel in meters. */
export interface MouthSpec {
	readonly x: number;
	readonly y: number;
	readonly radius: number;
	/** Radius of the loggia. */
	readonly bore: number;
	/** Plane of the thermal wall that covers the inner end. */
	readonly back: number;
	readonly front: number;
	readonly sides: number;
	/** Height of the planting, `0` for none. */
	readonly growth: number;
	/** Lit hash of the glazing. */
	readonly drift: number;
}

const RING_DEPTH = 0.24;
const RING_SCALE = 1.09;
/** Height of the floor below the axis, as a share of the bore. */
const FLOOR = 0.62;
const RAIL_HEIGHT = 0.72;
/** Setback of the rail behind the mouth, and its forward bulge. */
const RAIL_SETBACK = 0.18;
const BULGE = 0.12;
/** Setback of the glazing from the inner end. */
const GLAZING = 0.06;

/** Builds the complete barrel; LOD 1 narrows it straight to its glazing. */
export function buildMouth(surfaces: WallSurfaces, spec: MouthSpec): void {
	const { opaque } = surfaces;
	const { x, y, radius, bore, back, front, sides } = spec;
	const hoop = (size: number, z: number): Hoop => ({ x, y, radius: size, z, sides });
	opaque.paint(0.35 + 0.4 * spec.drift, WEAVE, 0.92);
	const neck = front - RING_DEPTH;
	if (opaque.lod > 0) {
		buildWovenShell(opaque, hoop(radius, back), hoop(radius, front));
		opaque.paint(0.55, 0.1, 0.62);
		const pane = hoop(bore * 0.92, front - 0.55);
		buildBands(opaque, [hoop(radius, front), pane]);
		buildGlazing(surfaces, spec, pane);
		return;
	}
	buildWovenShell(opaque, hoop(radius, back), hoop(radius, neck));
	opaque.paint(0.8, 0.1, 0.97);
	buildBands(opaque, [hoop(radius, neck), hoop(radius * RING_SCALE, front), hoop(bore, front)]);
	const pane = hoop(bore, back + GLAZING);
	opaque.paint(0.45, 0.1, 0.62);
	buildBands(opaque, [hoop(bore, front), pane]);
	buildGlazing(surfaces, spec, pane);
	buildInterior(surfaces, spec);
}

/** Pane at the inner end, at LOD 0 with a mullion. */
function buildGlazing({ opaque, glass }: WallSurfaces, spec: MouthSpec, pane: Hoop): void {
	glass.paint(spec.drift, 0.2, 0.7);
	buildFacet(glass, MaterialRole.glass, hoopPoints(glass.wall, pane).slice(1));
	if (opaque.lod > 0) return;
	const { x, y, bore } = spec;
	const [low, high, z] = [y - bore * FLOOR, y + bore * 0.98, pane.z + 0.05];
	const place = (px: number, py: number, pz: number) => squared(opaque.wall, [px, py, pz]);
	const line = (py: number) => [
		place(x - 0.05, py, pane.z),
		place(x - 0.05, py, z),
		place(x + 0.05, py, z),
		place(x + 0.05, py, pane.z)
	];
	opaque.paint(0.3, 0.1, 0.7);
	opaque.loft(MaterialRole.timber, [line(low), line(high)]);
}

/** Floor and rail; their ends are sunk into the wall of the barrel. */
function buildInterior(surfaces: WallSurfaces, spec: MouthSpec): void {
	const { opaque } = surfaces;
	const { y, bore, back, front, growth } = spec;
	const floor = y - bore * FLOOR;
	const rail = front - RAIL_SETBACK;
	const deck = [rail - 0.1, back].map((z) => chord(surfaces, spec, floor, z).filter(isEnd));
	opaque.paint(0.6, 0.1, 0.7);
	opaque.loft(MaterialRole.trim, deck);
	buildRail(surfaces, spec, [floor, rail]);
	if (growth > 0) buildPlanting(surfaces, spec, [floor, rail]);
}

/** Bulging glass pane below a timber handrail. */
function buildRail(
	surfaces: WallSurfaces,
	spec: MouthSpec,
	[floor, z]: readonly [number, number]
): void {
	const { opaque, glass } = surfaces;
	const top = floor + RAIL_HEIGHT;
	const line = (y: number, depth: number) => chord(surfaces, spec, y, z + depth, BULGE);
	glass.paint(0.12, 0.3, 0.85);
	glass.loft(MaterialRole.glass, [line(floor, 0.03), line(top, 0.03)]);
	glass.loft(MaterialRole.glass, [line(top, 0), line(floor, 0)]);
	opaque.paint(0.6, 0.1, 0.95);
	const [low, high] = [top, top + 0.06];
	const bar = [line(low, -0.02), line(low, 0.06), line(high, 0.06), line(high, -0.02)];
	bar.forEach((edge, i) => {
		opaque.loft(MaterialRole.timber, [edge, bar[(i + 1) % bar.length]]);
	});
}

/** Shrub behind the rail; it leans to one side and leaves the view open. */
function buildPlanting(
	surfaces: WallSurfaces,
	spec: MouthSpec,
	[floor, z]: readonly [number, number]
): void {
	const { opaque } = surfaces;
	const { growth, drift } = spec;
	const lean = drift < 0.5 ? 0 : 2;
	const crown = chord(surfaces, spec, floor + RAIL_HEIGHT, z - 0.45).map(
		([x, y, depth], i): Point => {
			const share = i === 1 ? 0.65 : 0.1;
			return [x, y + growth * (i === lean ? 1 : share), depth];
		}
	);
	opaque.paint(0.75, 0.74, 0.86);
	opaque.loft(MaterialRole.accent, [chord(surfaces, spec, floor, z - 0.12), crown]);
	opaque.loft(MaterialRole.accent, [crown, chord(surfaces, spec, floor, z - 0.8)]);
}

/** Left, middle and right point of a line across the barrel that ends inside its wall. */
function chord(
	{ opaque }: WallSurfaces,
	{ x, y: center, bore, radius }: MouthSpec,
	y: number,
	z: number,
	bulge = 0
): Point[] {
	const half = chordAt((bore + radius) / 2, [y, center]);
	return [-1, 0, 1].map((side) =>
		squared(opaque.wall, [x + side * half, y, z + (side === 0 ? bulge : 0)])
	);
}

function isEnd(_point: Point, index: number): boolean {
	return index !== 1;
}
