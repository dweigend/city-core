/** G12. Edge-hinged triangular shutters on a metal honeycomb or equilateral truss. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { openingSpan } from '../../facade/convex-cell.ts';
import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { clamp } from '../core/eco-layout.ts';
import { type GridCell, gridCells } from '../patterns/eco-grids.ts';
import { panel } from './cellular-shell-panels.ts';
import type { Skin } from './envelope-builders.ts';

/** Scales cell pitch at distance while preserving the rigid flap motion. */
export function buildKineticIris(skin: Skin): void {
	const { wall, tier, params, pattern, opaque, back } = skin;
	const frame = { left: 0, right: wall.width, low: tier.facadeY0, high: tier.height };
	const radius = Math.max(2.35, params.bay * 0.52) * (opaque.lod === 0 ? 1 : 1.85);
	const pitch = pattern === 'hex' ? radius : radius * 1.9;
	for (const cell of gridCells(pattern, frame, pitch, 0)) buildIris(skin, cell);
	const z = params.depth * 0.55;
	opaque.paint(0.5, 0.15, 0.8);
	for (const y of [frame.low, frame.high - 0.12]) {
		opaque.wallBox(MaterialRole.metal, {
			x0: 0,
			x1: wall.width,
			y0: y,
			y1: y + 0.12,
			z0: back,
			z1: z
		});
	}
}

function buildIris(skin: Skin, { border, center }: GridCell): void {
	const { opaque, params, actuation, wall } = skin;
	const z = params.depth * 0.55;
	opaque.paint(0.55, 0.15, 0.82);
	if (openingSpan(border) < 0.08) {
		panel(opaque, MaterialRole.metal, border, z - 0.12, z);
		return;
	}
	const frame = border.map((point) => center.clone().lerp(point, 0.97 - params.solid * 0.07));
	panel(opaque, MaterialRole.metal, border, z - 0.12, z, frame);
	const value = actuation(center.x, center.y);
	const angle = (clamp(value * (1 + 0.18 * wall.sunDot), 0, 1) * 85 * Math.PI) / 180;
	opaque.paint(value, 0.24, 0.96);
	frame.forEach((start, i) => {
		const end = frame[(i + 1) % frame.length];
		const hinge = start.clone().lerp(end, 0.5);
		const tip = hinge.clone().lerp(center, Math.cos(angle));
		const reach = Math.min(
			hinge.distanceTo(center) * Math.sin(angle),
			Math.max(0.35, params.depth * 0.95)
		);
		buildFlap(skin, [start, end, tip], z, reach);
	});
}

/** A triangular prism with the base fixed to its hinge axis. */
function buildFlap({ opaque }: Skin, points: Vector2[], z: number, rise: number): void {
	const role = MaterialRole.trim;
	const layer = (depth: number) =>
		points.map(({ x, y }, i): Point => [x, y, depth + (i === 2 ? rise : 0)]);
	const front = layer(z);
	const back = layer(z - 0.038);
	opaque.quad(role, ...front[0], ...front[1], ...front[2]);
	opaque.quad(role, ...back[2], ...back[1], ...back[0]);
	opaque.loft(
		role,
		[
			[...back, back[0]],
			[...front, front[0]]
		],
		true
	);
}
