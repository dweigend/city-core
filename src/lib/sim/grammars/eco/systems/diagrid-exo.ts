/** G15. Straight timber trusses and steel node plates carrying open decks and plug-in bays. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type BaySpan, bayBorders, groupStoreys, type StoreyGroup } from '../core/eco-layout.ts';
import { buildInfill } from './diagrid-exo-infill.ts';
import { buildPatchwork } from './diagrid-exo-patchwork.ts';
import type { Skin } from './envelope-builders.ts';

/** Builds the outer structural grid independently of what occupies the decks. */
export function buildDiagridExo(skin: Skin): void {
	if (skin.pattern === 'waffle') {
		buildPatchwork(skin);
		return;
	}
	const { tier, params, opaque, bays } = skin;
	const borders = bayBorders(bays);
	buildDecks(skin, borders);
	for (const group of groupStoreys(tier.facadeStoreys, params.order)) {
		for (const bay of bays) buildTruss(skin, group, bay);
		if (opaque.lod === 0) buildNodes(skin, group, borders);
	}
	if (opaque.lod === 0) buildInfill(skin);
}

function buildDecks({ tier, wall, params, opaque, back, pattern }: Skin, borders: number[]): void {
	const z = params.depth;
	opaque.paint(0.52, 0.12, 0.9);
	for (const { y0 } of tier.facadeStoreys) {
		opaque.wallBox(MaterialRole.trim, {
			x0: 0,
			x1: wall.width,
			y0,
			y1: y0 + 0.14,
			z0: back,
			z1: z + 0.04
		});
	}
	if (pattern === 'cross') {
		for (const x of borders) {
			opaque.wallBox(MaterialRole.metal, {
				x0: x - 0.09,
				x1: x + 0.09,
				y0: tier.facadeY0,
				y1: tier.height,
				z0: z - 0.2,
				z1: z + 0.04
			});
		}
	}
}

function buildTruss(skin: Skin, group: StoreyGroup, bay: BaySpan): void {
	const { opaque, params, pattern } = skin;
	const z = params.depth;
	const half = 0.07 + 0.14 * params.solid;
	const low = group.y0 + 0.07;
	const high = group.y1 - 0.07;
	const left = bay.x0 + half;
	const right = bay.x1 - half;
	const apex = pattern === 'triangle';
	const role = MaterialRole.timber;
	opaque.paint(0.55, 0.15, 0.94);
	const rising = [
		[left, low],
		[apex ? bay.x : right, high]
	] as const;
	const falling = [
		[right, low],
		[apex ? bay.x : left, high]
	] as const;
	opaque.rib(role, rising, { half, back: z - 0.22, front: z });
	opaque.rib(role, falling, { half, back: z, front: z + 0.22 });
	if (opaque.lod > 0) return;
	const y = apex ? high : (low + high) / 2;
	opaque.paint(0.4, 0.1, 0.9);
	opaque.wallBox(MaterialRole.metal, {
		x0: bay.x - 0.11,
		x1: bay.x + 0.11,
		y0: y - 0.11,
		y1: y + 0.11,
		z0: z - 0.22,
		z1: z + 0.29
	});
}

function buildNodes(skin: Skin, group: StoreyGroup, borders: number[]): void {
	const { tier, opaque, params, wall, pattern } = skin;
	const z = params.depth;
	if (pattern !== 'diamond') {
		opaque.paint(0.52, 0.12, 0.96);
		opaque.wallBox(MaterialRole.timber, {
			x0: 0,
			x1: wall.width,
			y0: group.y1 - 0.16,
			y1: group.y1,
			z0: z - 0.24,
			z1: z + 0.1
		});
	}
	for (const x of borders) {
		buildPlate(skin, x, group.y0 + 0.07);
		if (group.y1 === tier.height) buildPlate(skin, x, group.y1 - 0.07);
	}
}

function buildPlate({ opaque, params }: Skin, x: number, y: number): void {
	const z = params.depth;
	const half = 0.25;
	opaque.paint(0.4, 0.1, 0.92);
	opaque.wallBox(MaterialRole.metal, {
		x0: x - half,
		x1: x + half,
		y0: y - half,
		y1: y + half,
		z0: z - 0.08,
		z1: z + 0.25
	});
	opaque.paint(0.76, 0.1, 0.97);
	opaque.wallBox(MaterialRole.metal, {
		x0: x - 0.065,
		x1: x + 0.065,
		y0: y - 0.065,
		y1: y + 0.065,
		z0: z + 0.25,
		z1: z + 0.31
	});
}
