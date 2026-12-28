/** G11. Glass culture columns, return bends and lenticular reactors on steel headers. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, ring, trace } from '../core/eco-curve.ts';
import { bayBorders, clamp, groupStoreys, type StoreyGroup } from '../core/eco-layout.ts';
import { buildColonyGrid } from './algae-pbr-colony.ts';
import type { Skin } from './envelope-builders.ts';

interface Bank {
	readonly low: number;
	readonly high: number;
	readonly z: number;
	readonly pitch: number;
}

/** Connects each independent glass bank to a distributor and a degassing header. */
export function buildAlgaePbr(skin: Skin): void {
	if (skin.pattern === 'voronoi') {
		buildColonyGrid(skin);
		return;
	}
	const { tier, params, wall, opaque, pattern } = skin;
	const fine = opaque.lod === 0;
	const spacing = { vertical: fine ? 1.65 : 5, serpentine: fine ? 10 : 24, lens: fine ? 2.45 : 8 };
	const target = pattern === 'lens' ? spacing.lens : spacing.vertical;
	const buildTube = pattern === 'serpentine' ? buildCoil : buildRiser;
	const spacingMeters = pattern === 'serpentine' ? spacing.serpentine : target;
	const count = Math.max(1, Math.floor(wall.width / spacingMeters));
	const pitch = wall.width / count;
	for (const band of groupStoreys(tier.facadeStoreys, params.order)) {
		if (band.height < 0.7) continue;
		const bank = prepareBank(skin, band, pitch);
		for (let i = 0; i < count; i++) {
			const x = (i + 0.5) * pitch;
			paintCulture(skin, x, (bank.low + bank.high) / 2);
			buildTube(skin, bank, x);
		}
	}
}

function prepareBank(
	{ wall, opaque, params, bays, back }: Skin,
	band: StoreyGroup,
	pitch: number
): Bank {
	const z = params.depth;
	const low = band.y0 + 0.275;
	const high = band.y1 - 0.275;
	const fine = opaque.lod === 0;
	opaque.paint(0.55, 0.12, 0.94);
	for (const y of [low, high]) {
		const profile = ring(fine ? 8 : 4, (cos, sin) => [z + 0.185 * cos, y + 0.185 * sin] as const);
		opaque.sweep(MaterialRole.metal, [0, wall.width], () => profile.slice(0, -1), true);
		if (!fine) continue;
		for (const x of bayBorders(bays)) {
			opaque.wallBox(MaterialRole.metal, {
				x0: x - 0.07,
				x1: x + 0.07,
				y0: y - 0.14,
				y1: y + 0.14,
				z0: back,
				z1: z + 0.2
			});
		}
	}
	return { low, high, z, pitch };
}

function paintCulture({ glass, field, params }: Skin, x: number, y: number): void {
	const value = field(x, y);
	const density = clamp(params.activity + (value - 0.5) * (0.55 + 0.45 * params.gradient), 0, 1);
	glass.paint(value, 0.88 + 0.12 * density, 0.95);
}

function buildRiser(skin: Skin, bank: Bank, x: number): void {
	const { glass, opaque, pattern } = skin;
	const { low, high, z, pitch } = bank;
	const fine = opaque.lod === 0;
	const lens = pattern === 'lens';
	const radius = lens ? 0.065 : Math.min(0.2125, pitch * 0.32);
	glass.tube(
		MaterialRole.glass,
		[
			[x, low, z],
			[x, high, z]
		],
		radius,
		fine ? 6 : 4
	);
	if (lens) {
		const count = Math.max(1, Math.round((high - low) / pitch));
		const step = (high - low) / count;
		const size = 0.42 * Math.min(pitch, step);
		for (let i = 0; i < count; i++) buildLens(skin, x, low + (i + 0.5) * step, z, size);
		return;
	}
	if (!fine) return;
	const y = (high + low) / 2;
	opaque.wallBox(MaterialRole.metal, {
		x0: x - radius - 0.02,
		x1: x + radius + 0.02,
		y0: y - 0.035,
		y1: y + 0.035,
		z0: z - radius,
		z1: z + radius
	});
}

function buildLens(skin: Skin, x: number, y: number, z: number, radius: number): void {
	const { glass } = skin;
	paintCulture(skin, x, y);
	const sides = glass.lod === 0 ? 10 : 6;
	const depth = Math.min(0.35 * radius, z * 0.85);
	const rim = ring(sides, (cos, sin): Point => [x + radius * cos, y + radius * sin, z]);
	const pole = (offset: number) => rim.map((): Point => [x, y, z + offset]);
	glass.loft(MaterialRole.glass, [pole(-depth), rim, pole(depth)], true);
}

/** Alternating straight runs joined by semicircles of radius half the vertical pitch. */
function buildCoil({ glass }: Skin, { low, high, z, pitch }: Bank, x: number): void {
	const fine = glass.lod === 0;
	const length = high - low - Math.min(0.6, (high - low) / 3);
	const turns = 2 * Math.max(1, Math.round(length / (fine ? 0.9 : 3)));
	const step = length / turns;
	const radius = step / 2;
	const reach = Math.min(pitch * 0.33, pitch * 0.47 - radius);
	const start = low + (high - low - length) / 2;
	const path: Point[] = [
		[x - reach, low, z],
		[x - reach, start, z]
	];
	for (let i = 0; i < turns; i++) {
		const sign = (-1) ** i;
		const bend = trace(
			fine ? 3 : 2,
			(fraction): Point => [
				x + sign * (reach + radius * Math.sin(Math.PI * fraction)),
				start + step * i + radius * (1 - Math.cos(Math.PI * fraction)),
				z
			]
		);
		path.push(...bend);
	}
	path.push([x + reach, start + length, z], [x + reach, high, z]);
	glass.tube(MaterialRole.glass, path, Math.min(0.105, radius * 0.55), fine ? 5 : 4);
}
