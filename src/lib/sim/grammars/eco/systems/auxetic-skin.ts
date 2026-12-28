/** G13. Post-supported kirigami with alternating square hinges or re-entrant slit panels. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { MaterialRole } from '../../facade/facade-types.ts';
import { bayBorders } from '../core/eco-layout.ts';
import { auxeticOutline } from '../patterns/eco-auxetic.ts';
import { panel } from './cellular-shell-panels.ts';
import type { Skin } from './envelope-builders.ts';

/** Suspends each cut sheet between the floor and roof rails. */
export function buildAuxeticSkin(skin: Skin): void {
	const { opaque, wall, tier, params, bays, back } = skin;
	const { facadeY0: y0, height: y1 } = tier;
	const z = params.depth;
	opaque.paint(0.55, 0.18, 0.85);
	for (const x of bayBorders(bays)) {
		opaque.wallBox(MaterialRole.metal, {
			x0: x - 0.065,
			x1: x + 0.065,
			y0,
			y1,
			z0: z - 0.18,
			z1: z + 0.02
		});
	}
	for (const y of [y0, y1 - 0.14]) {
		opaque.wallBox(MaterialRole.metal, {
			x0: 0,
			x1: wall.width,
			y0: y,
			y1: y + 0.14,
			z0: back,
			z1: z
		});
	}
	for (const bay of bays) {
		const left = Math.max(0, bay.x0);
		const right = Math.min(wall.width, bay.x1);
		const pitch = opaque.lod === 0 ? 2.45 : 5.7;
		const columns = Math.max(1, Math.round((right - left) / pitch));
		const width = (right - left) / columns;
		for (let i = 0; i < columns; i++) buildColumn(skin, left + i * width, width, i);
	}
}

function buildColumn(skin: Skin, left: number, width: number, column: number): void {
	const { opaque, tier, params, actuation, pattern } = skin;
	const span = tier.height - tier.facadeY0;
	const pitch = opaque.lod === 0 ? 2.45 : 6;
	const rows = Math.max(1, Math.round(span / Math.max(width, pitch)));
	const height = span / rows;
	const front = params.depth;
	const back = front - 0.04 - params.solid * 0.1;
	for (let j = 0; j < rows; j++) {
		const low = tier.facadeY0 + j * height;
		const center = new Vector2(left + width / 2, low + height / 2);
		const epsilon = actuation(center.x, center.y);
		const outline = auxeticOutline(pattern, center, width, height, epsilon, column + j);
		opaque.paint(epsilon, 0.18, 0.95);
		if (pattern === 'waffle') {
			panel(opaque, MaterialRole.trim, outline, back, front);
			buildLigament(skin, center, width, height, back);
			continue;
		}
		const border = [
			new Vector2(left, low),
			new Vector2(left + width, low),
			new Vector2(left + width, low + height),
			new Vector2(left, low + height)
		];
		panel(opaque, MaterialRole.accent, border, back, front, outline);
	}
}

function buildLigament(
	{ opaque }: Skin,
	{ x, y }: Vector2,
	width: number,
	height: number,
	z: number
): void {
	const rail = { z0: z - 0.03, z1: z + 0.015 };
	opaque.wallBox(MaterialRole.metal, {
		x0: x - 0.025,
		x1: x + 0.025,
		y0: y - height / 2,
		y1: y + height / 2,
		...rail
	});
	if (opaque.lod === 0)
		opaque.wallBox(MaterialRole.metal, {
			x0: x - width / 2,
			x1: x + width / 2,
			y0: y - 0.025,
			y1: y + 0.025,
			...rail
		});
}
