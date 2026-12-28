/** G09. Bracketed planting troughs, stainless cable nets and catenary shade sails. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point2, trace } from '../core/eco-curve.ts';
import { bayBorders, groupStoreys, rollOf, type StoreyGroup } from '../core/eco-layout.ts';
import { buildIntegralTrough } from '../core/eco-organs.ts';
import { panel } from './cellular-shell-panels.ts';
import type { Skin } from './envelope-builders.ts';

/** Connects the detached rack to each group of storeys. */
export function buildCableTrellis(skin: Skin): void {
	const { opaque, tier, bays, params } = skin;
	const z = params.depth;
	const borders = bayBorders(bays);
	opaque.paint(0.5, 0.15, 0.9);
	for (const x of borders) {
		opaque.wallBox(MaterialRole.metal, {
			x0: x - 0.065,
			x1: x + 0.065,
			y0: tier.facadeY0,
			y1: tier.height,
			z0: z - 0.12,
			z1: z + 0.02
		});
	}
	for (const band of groupStoreys(tier.facadeStoreys, params.order)) {
		buildRack(skin, band, borders);
		if (band.height < 0.65) continue;
		buildNet(skin, band);
		buildSails(skin, band);
	}
}

function buildRack(skin: Skin, band: StoreyGroup, borders: readonly number[]): void {
	const { opaque, wall, back, params } = skin;
	const z = params.depth;
	const { y0, y1 } = band;
	opaque.paint(0.5, 0.15, 0.9);
	opaque.wallBox(MaterialRole.metal, {
		x0: 0,
		x1: wall.width,
		y0: y1 - 0.09,
		y1,
		z0: z - 0.13,
		z1: z + 0.02
	});
	for (const x of borders) {
		if (opaque.lod > 0 && x > 0 && x < wall.width) continue;
		opaque.wallBox(MaterialRole.metal, {
			x0: x - 0.08,
			x1: x + 0.08,
			y0,
			y1: y0 + 0.15,
			z0: back,
			z1: z + 0.18
		});
	}
	buildIntegralTrough(opaque, {
		columns: [0, wall.width],
		front: z + 0.24,
		back: z - 0.36,
		y0: y0 + 0.1,
		y1: y0 + 0.47,
		greenery: params.greenery
	});
}

function buildNet(skin: Skin, { y0, y1 }: StoreyGroup): void {
	const { opaque, pattern, params, wall } = skin;
	const vertical = pattern === 'vertical';
	const pitchTarget = vertical ? 1.1 : 1.98;
	const count = Math.max(1, Math.floor(wall.width / (opaque.lod === 0 ? pitchTarget : 5)));
	const pitch = wall.width / count;
	const step = pattern === 'diamond' ? 1.55 * pitch : 0.78 * pitch;
	const z = params.depth;
	const top = y1 - 0.05;
	const span = top - y0 - 0.3;
	const segments = vertical ? 1 : Math.ceil(span / step);
	opaque.paint(0.55, 0.1, 0.9);
	for (let i = 0; i < count; i++) {
		const path = Array.from({ length: segments + 1 }, (_, j): Point2 => {
			const drop = vertical ? j * span : Math.min(span, j * step);
			const wave = 1 - Math.abs(1 - ((drop / step) % 2));
			const offset = i % 2 === 0 ? wave : 1 - wave;
			return [pitch * (i + (vertical ? 0.5 : 0.02 + 0.96 * offset)), top - drop];
		});
		opaque.rib(MaterialRole.metal, path, { half: 0.022, back: z - 0.05, front: z });
		if (pattern === 'cross' && opaque.lod === 0) {
			const mirror = path.map(([x, y]): Point2 => [(2 * i + 1) * pitch - x, y]);
			opaque.rib(MaterialRole.metal, mirror, { half: 0.022, back: z, front: z + 0.05 });
		}
	}
}

function buildSails(skin: Skin, band: StoreyGroup): void {
	const { bays, opaque, tier, params, wall } = skin;
	if (opaque.lod > 0) return;
	for (const bay of bays) {
		const chance = rollOf(tier, 'sail', `${bay.key}/${band.index}`);
		if (chance >= params.activity * 0.48) continue;
		const left = Math.max(0, bay.x0);
		const right = Math.min(wall.width, bay.x1);
		const top = band.y1 - 0.055;
		const bottom = band.y0 + 0.43;
		const apex = band.index % 2 === 0 ? left : right;
		const corners = [new Vector2(apex, bottom), new Vector2(right, top), new Vector2(left, top)];
		const border = corners.flatMap((point, i) => sailEdge(point, corners[(i + 1) % 3]));
		opaque.paint(chance, 0.9, 0.97);
		panel(opaque, MaterialRole.trim, border, params.depth, params.depth + 0.033);
	}
}

function sailEdge(start: Vector2, end: Vector2): Vector2[] {
	const edge = end.clone().sub(start);
	const normal = new Vector2(-edge.y, edge.x).normalize();
	const sag = Math.min(0.45, 0.1 * edge.length());
	return trace(4, (fraction) =>
		start
			.clone()
			.lerp(end, fraction)
			.addScaledVector(normal, sag * (Math.cosh(1) - Math.cosh(2 * fraction - 1)))
	).slice(0, -1);
}
