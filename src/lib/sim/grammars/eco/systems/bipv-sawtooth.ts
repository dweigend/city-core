/** G10. Ventilated, solar-oriented photovoltaic shingles on offset metal rails. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { bayBorders, type StoreyBand } from '../core/eco-layout.ts';
import { buildIntegralTrough } from '../core/eco-organs.ts';
import type { Skin } from './envelope-builders.ts';

/** Builds paired spandrel courses in front of each thermal window row. */
export function buildBipvSawtooth(skin: Skin): void {
	const { tier, opaque, bays, params, back } = skin;
	const z = params.depth * 0.42;
	opaque.paint(0.5, 0.14, 0.86);
	for (const x of bayBorders(bays)) {
		opaque.wallBox(MaterialRole.metal, {
			x0: x - 0.047,
			x1: x + 0.047,
			y0: tier.facadeY0,
			y1: tier.height,
			z0: back,
			z1: z
		});
	}
	for (const row of tier.facadeStoreys) {
		if (row.height > 0.4) buildCourses(skin, row, z);
	}
}

function buildCourses(skin: Skin, row: StoreyBand, z: number): void {
	const { opaque, wall, params, back } = skin;
	const beta = ((4 + 26 * params.activity * (0.8 + 0.2 * wall.sunDot)) * Math.PI) / 180;
	const length = Math.min(row.height * 0.36, 0.5 + params.solid * 0.8);
	const height = length * Math.cos(beta);
	const reach = length * Math.sin(beta);
	const gap = Math.min(0.125, row.height * 0.04);
	const y0 = row.y0 + gap;
	const top = y0 + 2 * height + gap;
	opaque.paint(0.28, 0.18, 0.32);
	opaque.wallBox(MaterialRole.spandrel, {
		x0: 0,
		x1: wall.width,
		y0: row.y0,
		y1: top,
		z0: back,
		z1: z - 0.085
	});
	const count = opaque.lod === 0 ? 2 : 1;
	for (let i = 0; i < count; i++) {
		const y = y0 + i * (height + gap);
		buildRow(skin, {
			y,
			z,
			reach,
			height: count === 1 ? 2 * height : height,
			index: row.index * 2 + i
		});
	}
	if (params.greenery <= 0.35 || opaque.lod > 0) return;
	buildLedge(skin, top, z, reach);
}

function buildLedge({ wall, opaque, params }: Skin, top: number, z: number, reach: number): void {
	buildIntegralTrough(opaque, {
		columns: [0, wall.width],
		back: z,
		front: z + reach + 0.3,
		y0: top - 0.1,
		y1: top + 0.14,
		greenery: params.greenery
	});
}

interface Course {
	readonly y: number;
	readonly z: number;
	readonly height: number;
	readonly reach: number;
	readonly index: number;
}

function buildRow(skin: Skin, { y, z, height, reach, index }: Course): void {
	const { wall, opaque, pattern, field, bays } = skin;
	const count = opaque.lod === 0 ? Math.ceil(wall.width / 1.65) : bays.length;
	const step = wall.width / count;
	const stagger =
		pattern === 'diamond' && (opaque.lod === 0 ? index % 2 : Math.floor(index / 2) % 2) === 1;
	const front = z + reach;
	const module = MaterialRole.spandrel;
	const metal = MaterialRole.metal;
	const roles = [metal, metal, module, metal, metal];
	for (let i = stagger ? -1 : 0; i < count; i++) {
		const start = (i + (stagger ? 0.5 : 0)) * step;
		const left = Math.max(0, start) + 0.018;
		const right = Math.min(wall.width, start + step) - 0.018;
		const value = field((left + right) / 2, y + height / 2);
		const variation = Math.sin(13 * i + 7 * Math.floor(index / 2) + (index % 2)) ** 2;
		opaque.paint(Math.round(6 * (0.68 * value + 0.32 * variation)) / 6, 0.97, 0.96);
		opaque.sweep(roles, [left, right], () => [
			[front - 0.08, y],
			[front + 0.28 * reach, y - 0.04],
			[front, y + 0.05],
			[z, y + height],
			[z - 0.08, y + height]
		]);
	}
}
