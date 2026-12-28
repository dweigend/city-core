/** Independent deck occupants of G15. The first bay holds one continuous switchback stair. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, ring } from '../core/eco-curve.ts';
import { type BaySpan, rollOf, type StoreyBand } from '../core/eco-layout.ts';

import type { Skin } from './envelope-builders.ts';

interface Slot {
	readonly bay: BaySpan;
	readonly row: StoreyBand;
	readonly floor: number;
}

/** Reserves circulation and water storage before distributing pods and planted decks. */
export function buildInfill(skin: Skin): void {
	const { bays, tier, wall } = skin;
	const first = tier.dressed[0].edgeIndex;
	const offset = wall.facets === 1 ? wall.edgeIndex * bays.length : 0;
	for (const bay of bays) {
		const column = offset + bay.index;
		const stair = wall.facets === 1 ? wall.edgeIndex === first && bay.index === 0 : column === 0;
		buildColumn(skin, bay, column, stair);
	}
}

function buildColumn(skin: Skin, bay: BaySpan, column: number, stair: boolean): void {
	const { tier, params } = skin;
	for (const [floor, row] of tier.facadeStoreys.entries()) {
		if (row.height < 0.7) continue;
		const slot = { bay, row, floor };

		if (stair) buildStair(skin, slot);
		else if (column === 2 && floor % 2 === 0) buildTank(skin, slot);
		else if ((7 * column + 3 * floor) % 11 < 11 * params.activity) buildPod(skin, slot);
		else if (params.greenery > 0) buildGarden(skin, slot);
	}
}

function buildStair({ opaque, params, back }: Skin, { row, bay, floor }: Slot): void {
	const z = params.depth - 0.32;
	const low = row.y0 + 0.14;
	const sign = (-1) ** floor;
	const span = (bay.width * 104) / 120;
	const start = bay.x - (sign * span) / 2;
	const end = bay.x + (sign * span) / 2;
	const steps = 14;
	opaque.paint(0.55, 0.12, 0.92);
	for (let i = 0; i < steps; i++) {
		const x = start + (sign * span * (i + 0.5)) / steps;
		const y = low + (row.height * i) / steps;
		const half = span / steps / 2;
		opaque.wallBox(MaterialRole.timber, {
			x0: x - half,
			x1: x + half,
			y0: y - 0.08,
			y1: y,
			z0: back + 0.05,
			z1: z
		});
	}
	for (const depth of [back + 0.1, z - 0.05]) {
		buildRail(opaque, depth, start, end, low, row.height);
	}
}

function buildRail(
	opaque: Skin['opaque'],
	depth: number,
	start: number,
	end: number,
	low: number,
	rise: number
): void {
	const rail = (offset: number, half: number) => {
		const path = [
			[start, low + offset],
			[end, low + rise + offset]
		] as const;
		opaque.rib(MaterialRole.metal, path, { half, back: depth - 0.045, front: depth + 0.045 });
	};
	rail(-0.15, 0.095);
	rail(0.9, 0.035);
	for (const fraction of [0, 0.5, 1]) {
		const x = start + (end - start) * fraction;
		const y = low + rise * fraction;
		opaque.wallBox(MaterialRole.metal, {
			x0: x - 0.025,
			x1: x + 0.025,
			y0: y - 0.15,
			y1: y + 0.92,
			z0: depth - 0.03,
			z1: depth + 0.03
		});
	}
}

function buildTank({ opaque, params, back }: Skin, { row, bay }: Slot): void {
	const radius = Math.min((bay.width * 31) / 120, (params.depth - back) * 0.4);
	const z = back + radius + 0.06;
	const low = row.y0 + 0.14;
	const high = row.y1 - 0.28;
	const axis = (y: number): Point => [bay.x, y, z];
	opaque.paint(0.4, 0.14, 0.88);
	opaque.tube(MaterialRole.metal, [axis(low), axis(high)], radius, 12);
	opaque.paint(0.7, 0.12, 0.94);
	for (const y of [low + 0.12, high - 0.12]) {
		opaque.tube(MaterialRole.metal, [axis(y - 0.045), axis(y + 0.045)], radius + 0.045, 12);
	}
	opaque.tube(
		MaterialRole.metal,
		[axis(high), axis(high + 0.18)],
		(fraction) => radius * (1 - 0.75 * fraction),
		12
	);
}

function buildPod(skin: Skin, { bay, row, floor }: Slot): void {
	const { opaque, tier, params, back } = skin;
	const key = rollOf(tier, 'pod', `${bay.key}/${row.index}`);
	const z = params.depth - 0.32;
	const half = bay.width * 0.41;
	const bottom = row.y0 + 0.14;
	const top = row.y1 - 0.2;
	opaque.paint(key, 0.16, 0.94);
	opaque.wallBox(MaterialRole.accent, {
		x0: bay.x - half,
		x1: bay.x + half,
		y0: bottom,
		y1: top,
		z0: back,
		z1: z
	});
	if ((bay.index + 2 * floor) % 5 >= 3) return;
	for (const side of [-1, 1]) {
		const x = bay.x + side * half * 0.48;
		const y = (bottom + top) / 2;
		const rim = ring(
			8,
			(cos, sin): Point => [x + half * 0.46 * cos, y + 0.43 * (top - bottom) * sin, z + 0.045]
		);
		const pole = (depth: number) => rim.map((): Point => [x, y, depth]);
		skin.glass.paint(key, 0.82, 0.96);
		skin.glass.loft(MaterialRole.glass, [pole(z - 0.04), rim, pole(z + 0.29)], true);
	}
}

function buildGarden({ opaque, params }: Skin, { bay, row }: Slot): void {
	const z = params.depth - 0.34;
	const half = bay.width * 0.38;
	const { greenery } = params;
	const y = row.y0 + 0.54;
	const rise = row.height * 0.55 * greenery;
	const center = z - 0.3;
	opaque.paint(0.42, 0.5, 0.86);
	const bed = { x0: bay.x - half, x1: bay.x + half, z0: z - 0.6, z1: z };
	opaque.wallBox(MaterialRole.accent, { ...bed, y0: row.y0 + 0.14, y1: y });
	opaque.paint(0.55, 0.75, 0.96);
	opaque.wallBox(MaterialRole.accent, { ...bed, y0: y, y1: y + 0.12 * greenery });
	const crown = ring(
		5,
		(cos, sin): Point => [
			bay.x + greenery * 0.8 * cos,
			y + rise * 0.65,
			center - greenery * 0.65 * sin
		]
	);
	const tip = (height: number) => crown.map((): Point => [bay.x, height, center]);
	opaque.loft(MaterialRole.accent, [tip(y), crown, tip(y + rise * 1.35)], true);
}
