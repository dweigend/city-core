/** G14. Continuous mineral webs with directional throats and shaded planting ledges. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { openingSpan } from '../../facade/convex-cell.ts';
import { MaterialRole } from '../../facade/facade-types.ts';
import { applyGradient } from '../core/eco-field.ts';
import { rollOf } from '../core/eco-layout.ts';
import { type GridCell, gridCells } from '../patterns/eco-grids.ts';
import { panel } from './cellular-shell-panels.ts';
import type { Skin } from './envelope-builders.ts';

/** Builds the perimeter beams and tessellates their clear span. */
export function buildCellularShell(skin: Skin): void {
	const { tier, wall, back, opaque, pattern, params } = skin;
	const { height, facadeY0 } = tier;
	const trim = Math.min(0.16, wall.width / 6, (height - facadeY0) / 6);
	const frame = { left: trim, right: wall.width - trim, low: facadeY0 + trim, high: height - trim };
	const section = { z0: back, z1: params.depth };
	opaque.paint(0.48, 0.12, 0.95);
	for (const y of [facadeY0, height - trim]) {
		opaque.wallBox(MaterialRole.trim, { x0: 0, x1: wall.width, y0: y, y1: y + trim, ...section });
	}
	for (const x of [0, wall.width - trim]) {
		opaque.wallBox(MaterialRole.trim, {
			x0: x,
			x1: x + trim,
			y0: frame.low,
			y1: frame.high,
			...section
		});
	}
	const pitch = Math.max(2.85, params.bay * 0.56) * (opaque.lod === 0 ? 1 : 2.4);
	const radius = pattern === 'hex' ? pitch * 0.74 : pitch;
	const segments = opaque.lod === 0 ? 16 : 8;
	gridCells(pattern, frame, radius, segments).forEach((cell, i) => {
		buildReveal(skin, cell, i);
	});
}

function buildReveal(skin: Skin, cell: GridCell, index: number): void {
	const { opaque, wall, params, field } = skin;
	const { border, center, aperture } = cell;
	const front = params.depth;
	const span = openingSpan(border);
	const value = applyGradient(0.5, params.gradient, field(center.x, center.y));
	opaque.paint(value, 0.15, 0.93);
	if (span < 0.08) {
		panel(opaque, MaterialRole.wall, border, 0, front);
		return;
	}
	const opening = 0.91 + 0.12 * params.activity - 0.16 * params.solid;
	const lips = aperture.map((point) => center.clone().lerp(point, opening * (0.54 + 0.46 * value)));
	const depth = (0.2 + 0.16 * front) * (1 - 0.55 * value);
	const tilt = new Vector2(wall.sunSide * (2 * value - 1), 0.58);
	const offset = tilt.multiplyScalar(0.09 * 4 * span * depth);
	const throat = lips.map((point) => point.clone().lerp(center, depth).add(offset));
	panel(opaque, MaterialRole.wall, border, 0, front, lips, throat);
	buildPocket(skin, lips, value, index);
}

function buildPocket(skin: Skin, lips: Vector2[], value: number, index: number): void {
	const { opaque, tier, params, wall } = skin;
	const chance = rollOf(tier, 'soil', `${wall.edgeIndex}/${index}`);
	if (opaque.lod > 0 || chance >= params.greenery * (1 - value)) return;
	const low = lips.reduce((lowest, point) => (point.y < lowest.y ? point : lowest));
	const half = Math.min(0.45, low.x, wall.width - low.x);
	const front = params.depth;
	opaque.paint(value, 0.75, 0.78);
	opaque.wallBox(MaterialRole.accent, {
		x0: low.x - half,
		x1: low.x + half,
		y0: low.y - 0.1,
		y1: low.y + 0.16,
		z0: front * 0.46,
		z1: front + 0.14
	});
}
