/** Recessed triangular loggias, open jaali and wintergarden prisms between the leaning chords. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { gradedAt } from '../core/eco-frame.ts';
import { clamp, type StoreyGroup } from '../core/eco-layout.ts';
import { buildFacet, buildMember } from '../core/eco-member.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';
import type { Skin } from './envelope-builders.ts';

/** Slab edge depths and truss pitch in meters. */
export interface Pleat extends StoreyGroup {
	/** Lower slab projection from the wall in meters. */
	readonly z0: number;
	/** Upper slab projection from the wall in meters. */
	readonly z1: number;
	/** Horizontal pitch of a truss in meters. */
	readonly width: number;
}

/** Builds a glazed room behind the outer frame, with a planted sill. */
export function buildLoggia(skin: Skin, fold: Pleat, x: number): void {
	const { glass, opaque, params, back } = skin;
	if (opaque.lod > 0) return;
	const { y0, y1, width, z0 } = fold;
	const half = width * 0.48;
	const z = back + 0.12;
	glass.paint(0.4, 0.2, 0.82);
	prism(glass, MaterialRole.glass, [
		[x - half, y0, z],
		[x + half, y0, z],
		[x, y1, z]
	]);
	const reach = width * (0.15 + 0.14 * params.greenery);
	const span = { x0: x - reach, x1: x + reach, z0: z0 - 0.34, z1: z0 + 0.02 };
	opaque.paint(0.52, 0.1, 0.95);
	opaque.wallBox(MaterialRole.timber, { ...span, y0: y0 + 0.08, y1: y0 + 0.34 });
	if (params.greenery === 0) return;
	opaque.paint(0.58, 0.72, 0.94);
	opaque.wallBox(MaterialRole.accent, {
		...span,
		y0: y0 + 0.34,
		y1: y0 + 0.36 + 0.48 * params.greenery
	});
}

/** Inclines every screen and its secondary truss between the same two slab edges. */
export function buildInverted(skin: Skin, fold: Pleat, x: number): void {
	const { opaque, glass, params, pattern } = skin;
	const { width, y0, y1, z0, z1 } = fold;
	const half = width / 2;
	const glazed = pattern === 'triangle';
	const active = gradedAt(skin, params.activity, [x, y0]);
	const points: Point[] = [
		[x, y0, z0],
		[x + half, y1, z1],
		[x - half, y1, z1]
	];
	if (glazed) {
		glass.paint(0.48, 0.82, 0.95);
		prism(glass, MaterialRole.glass, points);
	} else if (opaque.lod > 0) {
		opaque.paint(0.75, 0.86, 0.92);
		prism(opaque, MaterialRole.metal, points);
	}
	if (opaque.lod > 0) return;
	const steps = glazed ? 3 : 6;
	const gauge = glazed ? 0.03 + 0.04 * active : (0.06 + params.solid * 0.065) * (1 - 0.46 * active);
	opaque.paint(0.45, glazed ? 0.12 : 0.5, 0.92);
	for (let i = 1; i < steps; i++) {
		const fraction = i / steps;
		for (const side of [-1, 1]) buildLath(skin, fold, x, side, fraction, gauge);
	}
}

function buildLath(
	skin: Skin,
	fold: Pleat,
	x: number,
	side: number,
	fraction: number,
	half: number
): void {
	const { width, y0, z0, z1, height } = fold;
	const glazed = skin.pattern === 'triangle';
	const role = glazed ? MaterialRole.timber : MaterialRole.accent;
	const start = x + (side * width * fraction) / 2;
	const end = x + side * width * (fraction - 0.5);
	const offset = glazed ? 0.035 : side * 0.035 - 0.03;
	const radius = half * 1.4;
	const cap = (u: number) => clamp(u, radius, skin.wall.width - radius);
	const cut = (u: number) => (skin.wall.facets === 1 ? cap(u) : u);
	const point = (u: number): Point => {
		const v = fraction + ((1 - fraction) * (u - start)) / (end - start);
		return [u, y0 + height * v, z0 + (z1 - z0) * v + offset];
	};
	if (Math.abs(cut(start) - cut(end)) < 0.01) return;
	const path = [point(cut(start)), point(cut(end))];
	buildMember(skin.opaque, { role, sides: 3, radius, path });
}

function prism(surface: OrganicSurface, role: MaterialRole, face: Point[]): void {
	const back = face.map(([x, y, z]): Point => [x, y, z - 0.055]);
	buildFacet(surface, role, face);
	surface.loft(
		role,
		[
			[...back, back[0]],
			[...face, face[0]]
		],
		true
	);
	buildFacet(surface, role, back.reverse());
}
