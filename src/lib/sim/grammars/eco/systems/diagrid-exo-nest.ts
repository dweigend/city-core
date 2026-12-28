/** Hanging glazed ovoid in a timber cage, the spherical Voronoi dual of an icosahedron. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, ring } from '../core/eco-curve.ts';
import { buildFacet, buildMember } from '../core/eco-member.ts';
import type { Slot } from './diagrid-exo-patchwork.ts';
import type { Skin } from './envelope-builders.ts';

/** The four latitudes of a unit dodecahedron projected onto its polar axis. */
const OUTER = Math.sqrt((5 + 2 * Math.sqrt(5)) / 15);
const INNER = Math.sqrt((5 - 2 * Math.sqrt(5)) / 15);

/** Suspends the nest from the ceiling and fits its glazing inside the pentagonal ribs. */
export function buildNest(skin: Skin, slot: Slot): void {
	const { glass, opaque } = skin;
	const { x, y, z, height, width, active } = slot;
	const radius = Math.min(height * 0.45, width * 0.43);
	const center = z - radius * 0.14;
	const place = (u: number, v: number, w: number): Point => [
		x + u * radius,
		y + v * radius * 1.08,
		center + radius * w * (0.72 + active * 0.45)
	];
	const fine = opaque.lod === 0;
	const latitudes = fine ? [-OUTER, -INNER, INNER, OUTER] : [-1, -0.5, 0.5, 1];
	const shell = latitudes.map((level) => {
		const size = Math.sqrt(1 - level ** 2);
		return ring(fine ? 10 : 5, (cos, sin) => place(size * cos, size * sin, level));
	});
	glass.paint(0.53, 0.82, 0.93);
	if (!fine) {
		glass.loft(MaterialRole.glass, shell, true);
		return;
	}
	suspend(opaque, slot, center, radius);
	buildCage(skin, shell, radius);
}

function suspend(
	opaque: Skin['opaque'],
	{ x, y, height }: Slot,
	center: number,
	radius: number
): void {
	opaque.paint(0.62, 0.16, 0.95);
	buildMember(opaque, {
		path: [
			[x, y + radius * 0.8, center],
			[x, y + height * 0.5, center]
		],
		radius: 0.09,
		sides: 4,
		role: MaterialRole.metal
	});
}

function buildCage({ opaque, glass }: Skin, rings: Point[][], radius: number): void {
	const rib = (start: Point, end: Point) =>
		buildMember(opaque, { path: [start, end], radius: radius * 0.055, sides: 3 });
	const [rear, low, high, front] = rings;
	const pane = (face: Point[]) => buildFacet(glass, MaterialRole.glass, face);
	pane([0, 2, 4, 6, 8].map((i) => front[i]));
	pane([9, 7, 5, 3, 1].map((i) => rear[i]));
	for (let i = 0; i < 10; i += 2) {
		const odd = i + 1;
		const next = (odd + 2) % 10;
		pane([front[i + 2], front[i], high[i], low[odd], high[i + 2]]);
		pane([rear[odd], rear[next], low[next], high[i + 2], low[odd]]);
		rib(front[i], front[i + 2]);
		rib(front[i], high[i]);
		rib(high[i], low[odd]);
		rib(low[odd], high[i + 2]);
		rib(low[odd], rear[odd]);
		rib(rear[odd], rear[next]);
	}
}
