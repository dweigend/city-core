/** Interchangeable screens, bamboo loggias and exterior stairs in the open frame. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, ring } from '../core/eco-curve.ts';
import { rollOf } from '../core/eco-layout.ts';
import { buildFacet } from '../core/eco-member.ts';
import type { Slot } from './diagrid-exo-patchwork.ts';
import type { Skin } from './envelope-builders.ts';

/** Perforated guard or full screen assembled around two unequal square openings. */
export function buildMesh({ opaque, tier }: Skin, slot: Slot): void {
	const { key, x, y, z, width, height, active } = slot;
	const left = x - width / 2;
	const bottom = y - height / 2;
	opaque.paint(0.75, 0.86, 0.93);
	const panel = (u: number, v: number, w: number, panelHeight: number) =>
		opaque.wallBox(MaterialRole.metal, {
			x0: left + u,
			x1: left + u + w,
			y0: bottom + v,
			y1: bottom + v + panelHeight,
			z0: z - 0.09,
			z1: z
		});
	if (rollOf(tier, 'balcony', key) < 0.35) {
		panel(0, 0, width, height * (0.32 + active * 0.16));
		return;
	}
	const side = Math.min(height * 0.46, width * 0.3);
	const sill = height * (0.12 + active * 0.26);
	const split = width * 0.54;
	panel(0, 0, width, sill);
	panel(0, sill, split - side * 1.28, height - sill);
	panel(split - side * 1.28, sill + side, side, height - sill - side);
	panel(split - side * 0.28, sill, side * 0.28, height - sill);
	if (opaque.lod > 0) return;
	panel(split, sill, width - split, height * 0.21);
	const small = side * 0.61;
	const head = sill + height * 0.21 + small;
	panel(split + small, sill + height * 0.21, width - split - small, small);
	panel(split, head, width - split, height - head);
}

/** Clay blocks turn progressively from flush to sixty degrees across the opening. */
export function buildBlocks({ opaque }: Skin, slot: Slot): void {
	const { x, y, z, width, height, active } = slot;
	const fine = opaque.lod === 0;
	const columns = fine ? Math.max(2, Math.min(6, Math.floor(width * 1.35))) : 3;
	const rows = fine ? 4 : 1;
	const step = width / columns;
	const course = height / rows;
	opaque.paint(0.4, 0.5, 0.94);
	for (let j = 0; j < rows; j++) {
		const low = y - height / 2 + j * course;
		opaque.wallBox(MaterialRole.wall, {
			x0: x - width / 2,
			x1: x + width / 2,
			y0: low + course * 0.8,
			y1: low + course,
			z0: z - 0.36,
			z1: z + 0.12
		});
		for (let i = 0; i < columns; i++) {
			const fraction = (i + j * 0.5) / (columns - 1 + (rows - 1) * 0.5);
			const angle = ((fraction * Math.PI) / 3) * (0.6 + 0.4 * active);
			const center = x - width / 2 + step * (i + 0.5);
			buildBlock(opaque, [center, low, z - 0.09], step, course * 0.8, angle);
		}
	}
}

function buildBlock(
	opaque: Skin['opaque'],
	[x, y, z]: Point,
	step: number,
	rise: number,
	angle: number
): void {
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const loop = (v: number) =>
		ring(4, (cosine, sine): Point => {
			const u = (cosine - sine) * step * 0.43;
			const w = -(cosine + sine) * 0.11;
			return [x + cos * u - sin * w, v, z + sin * u + cos * w];
		});
	const base = loop(y);
	const top = loop(y + rise);
	opaque.loft(MaterialRole.wall, [base, top], true);
	buildFacet(opaque, MaterialRole.wall, top.slice(1));
	buildFacet(opaque, MaterialRole.wall, base.slice(1).reverse());
}

/** Inclined red cheek and handrail with individual treads at close range. */
export function buildStairs({ opaque, tier, back }: Skin, slot: Slot): void {
	const { key, x, y, z, width, height } = slot;
	const run = width * (rollOf(tier, 'flight', key) < 0.5 ? -0.84 : 0.84);
	const low = y - height / 2;
	const start = x - run / 2;
	opaque.paint(0.2, 0.25, 0.94);
	const role = MaterialRole.accent;
	for (const offset of [0, 0.72]) {
		const path = [
			[start, low + offset],
			[start + run * (1 - offset / height), low + height]
		] as const;
		opaque.rib(role, path, { half: offset ? 0.05 : 0.15, back: z - 0.19, front: z - 0.06 });
	}
	if (opaque.lod > 0) return;
	buildTreads(opaque, back, start, low, run, height, z);
}

function buildTreads(
	opaque: Skin['opaque'],
	back: number,
	start: number,
	low: number,
	run: number,
	height: number,
	z: number
): void {
	const role = MaterialRole.accent;
	const count = 13;
	for (let i = 0; i < count; i++) {
		const u = start + ((i + 0.5) * run) / count;
		const v = low + ((i + 0.5) * height) / count;
		const half = Math.abs(run) / count / 2;
		opaque.wallBox(role, {
			x0: u - half,
			x1: u + half,
			y0: v - 0.07,
			y1: v,
			z0: back,
			z1: z - 0.15
		});
		if (i % 3 !== 0 || v + 0.72 > low + height) continue;
		opaque.wallBox(role, {
			x0: u - 0.03,
			x1: u + 0.03,
			y0: v,
			y1: v + 0.73,
			z0: z - 0.15,
			z1: z - 0.09
		});
	}
}

/** Bamboo V-struts support a slatted shade over a planted terrace. */
export function buildPergola({ opaque, params, back }: Skin, slot: Slot): void {
	const { x, y, width, height, z, active } = slot;
	const low = y - height / 2;
	const top = y + height / 2;
	opaque.paint(0.62, 0.5, 0.96);
	for (const side of [-1, 1]) {
		const path = [
			[x, low],
			[x + side * width * 0.46, top]
		] as const;
		opaque.rib(MaterialRole.timber, path, { half: 0.075, back: z - 0.18, front: z });
	}
	if (opaque.lod > 0) return;
	const count = 5 + Math.round(5 * active);
	for (let i = 0; i < count; i++) {
		const u = x + width * ((i + 0.5) / count - 0.5);
		opaque.wallBox(MaterialRole.timber, {
			x0: u - 0.06,
			x1: u + 0.06,
			y0: top - 0.13,
			y1: top,
			z0: back,
			z1: z + 0.24
		});
	}
	buildBed(opaque, slot, params.greenery);
}

function buildBed(
	opaque: Skin['opaque'],
	{ x, y, z, width, height }: Slot,
	greenery: number
): void {
	const low = y - height / 2;
	const bed = { x0: x - width / 2, x1: x + width / 2, z0: z - 0.25, z1: z + 0.15 };
	opaque.wallBox(MaterialRole.timber, { ...bed, y0: low, y1: low + 0.32 });
	if (greenery === 0) return;
	opaque.paint(0.6, 0.72, 0.96);
	opaque.wallBox(MaterialRole.accent, {
		...bed,
		y0: low + 0.32,
		y1: low + 0.32 + greenery * 0.6
	});
}
