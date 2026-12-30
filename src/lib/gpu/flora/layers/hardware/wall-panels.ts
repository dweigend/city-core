/** Cohabitation tiles for insects and moss, and glazed plant pockets (A9). */

import {
	type BufferGeometry,
	CircleGeometry,
	CylinderGeometry,
	SphereGeometry
} from 'three/webgpu';
import type { HardwareItem } from '../../../../sim/flora/growers/hardware/hardware-types.ts';
import type { Vec3 } from '../../../../sim/ports.ts';
import { ecoPaints } from './eco-paints.ts';
import { type EcoAsset, ecoBox, ecoPart } from './eco-parts.ts';
import { fernTuft, mossDome, succulentRosette } from './small-greens.ts';

const TILE_PAINTS = [ecoPaints.mycelium, ecoPaints.hempcrete, ecoPaints.cork] as const;
const GLAZES = [ecoPaints.sageGlaze, ecoPaints.clayGlaze, ecoPaints.creamGlaze] as const;
/** Width of a tile and of a pocket in meters. */
const TILE_PITCH = 0.34;
const POCKET_PITCH = 0.46;
const POCKET_ROW = 0.5;
/** Shares of tiles that carry moss, and that stay closed. */
const MOSSY = 0.3;
const CLOSED = 0.38;

/** Hexagonal grown tiles of mycelium, hempcrete and cork. */
export function habitatPanel(
	{ width, height, depth }: HardwareItem,
	random: () => number
): EcoAsset {
	const columns = Math.max(2, Math.round(width / TILE_PITCH));
	const pitch = width / (columns + 0.5);
	const radius = pitch / Math.sqrt(3);
	const rows = Math.max(2, Math.floor((height - radius) / (radius * 1.5)));
	const tiles = Array.from({ length: rows * columns }, (_, i) => {
		const row = Math.floor(i / columns);
		const x = ((i % columns) + (row % 2) * 0.5 + 0.5) * pitch - width / 2;
		const center: Vec3 = [x, 0.55 + radius + row * radius * 1.5, 0];
		return habitatTile(center, radius * 0.955, depth * (0.7 + random() * 0.9), random);
	});
	return { solid: tiles.flat() };
}

/** Staggered glazed half bowls with ferns and succulents. */
export function ceramicPockets({ width, height }: HardwareItem, random: () => number): EcoAsset {
	const columns = Math.max(1, Math.round(width / POCKET_PITCH));
	const pitch = width / columns;
	const rows = Math.max(2, Math.floor((height - 0.3) / POCKET_ROW));
	const radius = Math.min(0.2, pitch * 0.42);
	const pockets = Array.from({ length: rows * columns }, (_, i) => {
		const row = Math.floor(i / columns);
		const shift = columns > 1 ? ((row % 2) - 0.5) * pitch * 0.4 : (row % 2) * 0.1 - 0.05;
		const x = ((i % columns) + 0.5) * pitch - width / 2 + shift;
		const y = 0.75 + row * POCKET_ROW;
		const shell = new SphereGeometry(radius, 14, 7, 0, Math.PI, Math.PI * 0.42, Math.PI * 0.58);
		const rim: Vec3 = [x, y + radius * 0.2, radius * 0.42];
		const isFern = random() < 0.68;
		return [
			ecoPart(shell.scale(1, 1.25, 1).translate(x, y, 0), GLAZES[(row * 2 + i) % GLAZES.length]),
			ecoBox([radius * 1.7, 0.02, radius * 0.8], rim, ecoPaints.biochar),
			isFern
				? fernTuft(rim, radius * 1.75, random, 7)
				: succulentRosette(rim, radius * 0.8, ecoPaints.succulent)
		];
	});
	return { solid: pockets.flat() };
}

/** One tile with a moss cushion, four insect hollows or a closed face. */
function habitatTile(
	[x, y]: Vec3,
	radius: number,
	depth: number,
	random: () => number
): BufferGeometry[] {
	const use = random();
	const prism = new CylinderGeometry(radius * 0.86, radius, depth, 6).rotateX(Math.PI / 2);
	// Unshared corners keep the six faces flat.
	const body = prism.translate(x, y, depth / 2).toNonIndexed();
	body.computeVertexNormals();
	const paint = TILE_PAINTS[Math.floor(random() * TILE_PAINTS.length)];
	const tile = ecoPart(body, paint);
	if (use < MOSSY) return [tile, mossDome([x, y, depth], radius * 0.7, random)];
	if (use > 1 - CLOSED) return [tile];
	// Only the dark opening of a hollow is visible, so a disc in front of the tile is enough.
	const hollows = [-0.31, 0.31].flatMap((up) =>
		[-0.31, 0.31].map((side) => {
			const disc = new CircleGeometry(radius * (0.1 + random() * 0.1), 9);
			const placed = disc.translate(x + side * radius, y + up * radius, depth + 0.004);
			return ecoPart(placed, ecoPaints.hollow);
		})
	);
	return [tile, ...hollows];
}
