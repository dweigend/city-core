/** G08. Load-bearing ceramic cells around weighted window sites, with recessed habitat bowls. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { cellCentroid, openingSpan } from '../../facade/convex-cell.ts';
import { MaterialRole } from '../../facade/facade-types.ts';
import type { PowerSite } from '../../facade/power-cells.ts';
import { bayBorders, clamp, rollOf } from '../core/eco-layout.ts';
import { buildRainGully } from '../core/eco-organs.ts';
import { ecoPowerCells, insetPocket } from '../patterns/eco-power-cells.ts';
import { face, panel, sides } from './cellular-shell-panels.ts';
import type { Skin } from './envelope-builders.ts';

/** Reserves the glazing before tessellating the remaining load paths. */
export function buildCohabitation(skin: Skin): void {
	const { wall, tier, pattern, opaque, bays, params, back } = skin;
	const { height, facadeY0, facadeStoreys } = tier;
	const verticalScale = pattern === 'ovoid' ? 0.54 : 0.8;
	const bounds = { left: 0, right: wall.width, low: facadeY0, high: height };
	const piers = bayBorders(bays);
	const blocks = piers.flatMap((x, i) => blockSites(skin, x, i));
	const windows = windowSites(skin, blocks, verticalScale);
	const cells = ecoPowerCells([...blocks, ...windows], bounds, 3, verticalScale);
	cells.slice(0, blocks.length).forEach((cell, i) => {
		if (cell.length > 2 && openingSpan(cell) > 0.05) buildBlock(skin, cell, i);
	});
	const brackets = opaque.lod === 0 ? facadeStoreys.map(({ y0 }) => y0 + 0.15) : [];
	const drains = piers.filter((x) => x > 0.2 && x < wall.width - 0.2);
	if (drains.length === 0 && bays[0].isOwned) drains.push(0.23);
	for (const x of drains.filter((_, i) => i % 2 === 0)) {
		buildRainGully(opaque, {
			x,
			y0: facadeY0,
			y1: height,
			z: params.depth + 0.1,
			wallZ: back,
			brackets
		});
	}
}

function blockSites(skin: Skin, x: number, column: number): PowerSite[] {
	const { tier, wall, pattern, opaque, params } = skin;
	const height = tier.height - tier.facadeY0;
	const count = Math.max(1, Math.round(height / (opaque.lod === 0 ? 3.5 : 6)));
	const shift = pattern === 'hex' ? 0 : 0.3;
	return Array.from({ length: count }, (_, i) => {
		const key = `${wall.edgeIndex}/${column}/${i}`;
		const random = (kind: string) => rollOf(tier, kind, key);
		const stagger = column % 2 === 0 ? -0.15 : 0.15;
		const u = x / wall.width;
		const v = (i + 0.5 + stagger + shift * (random('row') - 0.5)) / count;
		const modulation = shift * Math.sin(3 * Math.PI * u + 1) * Math.sin(3 * Math.PI * v);
		const beta = clamp(0.5 + params.gradient * (v - 0.5) + modulation, 0, 1);
		const radius = random('mix') < params.activity * shift ? 0.35 : 1.25 - beta * 0.9;
		const point = new Vector2(x + shift * (random('pier') - 0.5), tier.facadeY0 + height * v);
		return { point, weight: radius ** 2 };
	});
}

/** Power differences are affine. Their maxima over the glazing occur at its corners. */
function windowSites(
	{ tier, bays, params }: Skin,
	blocks: PowerSite[],
	verticalScale: number
): PowerSite[] {
	const solid = Math.max(0.6, params.solid);
	const glazed = tier.facadeStoreys.filter((row) => row.isGlazed);
	return bays.flatMap(({ x, width }) =>
		glazed.map(({ y0, y1 }) => {
			const half = (width * Math.max(0.2, 1.15 * (1 - solid))) / 2;
			const sill = y0 + 0.1 + 0.8 * solid;
			const head = y1 - 0.35;
			const point = new Vector2(x, (sill + head) / 2);
			const weight = blocks.reduce((maximum, block) => {
				const dx = Math.abs(block.point.x - x);
				const dy = Math.abs(block.point.y - point.y);
				const advantage =
					dx * (2 * half - dx) + verticalScale * verticalScale * dy * (head - sill - dy);
				return Math.max(maximum, block.weight + advantage + 0.04);
			}, 1);
			return { point, weight };
		})
	);
}

function buildBlock(skin: Skin, cell: Vector2[], index: number): void {
	const { opaque, tier, wall, params, field, back } = skin;
	const { x, y } = cellCentroid(cell);
	const key = `${wall.edgeIndex}/${index}`;
	const tone = rollOf(tier, 'clay', key);
	const depth = params.depth * (0.62 + 0.38 * tone);
	const density = clamp(params.greenery + (params.gradient * (field(x, y) - 0.5)) / 2, 0, 1);
	const planted = rollOf(tier, 'plant', key) < density;
	const border = insetPocket(cell, 0.985, 0);
	const role = MaterialRole.wall;
	opaque.paint(tone, 0.5, 0.94);
	if (!planted && rollOf(tier, 'nest', key) >= params.activity) {
		panel(opaque, role, border, back, depth);
		return;
	}
	const pocket = insetPocket(cell, planted ? 0.7 : 0.43, opaque.lod === 0 ? 2 : 0);
	const base = back + (depth - back) * (planted ? 0.62 : 0.18);
	face(opaque, role, border, back, false);
	sides(opaque, role, border, back, border, depth);
	face(opaque, role, border, depth, true, pocket);
	opaque.paint(tone, 0.5, 0.58);
	sides(opaque, role, pocket, depth, pocket, base);
	opaque.paint(field(x, y), planted ? 0.75 : 0.12, planted ? 0.66 : 0.25);
	face(opaque, planted ? MaterialRole.accent : MaterialRole.door, pocket, base, true);
}
