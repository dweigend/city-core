/** Shapes urban parcels on a relaxed quad layout with pinned boundary points. */

import { rng } from '../seeded-random.ts';
import { POLYGON_BLOCK_SPACING } from './block-boundary.ts';
import type { Cell } from './cell-frame.ts';
import type { PolygonsValues } from './grid-options.ts';
import { organicBlocks } from './organic-blocks.ts';
import { center, mix, type Point, type Ring, type Shape } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { cornerQuality } from './quad-relaxation.ts';

interface Junction {
	readonly key: string;
	readonly rings: Point[][];
}

const JITTER_SHARE = 0.35;
const MINIMUM_QUALITY = 0.38;
const SPLIT_CHANCE = 0.9;
const BASE_CUT = 0.32;
const CUT_VARIATION = 0.24;

/** Opens four-way junctions into short links between pairs of three-way junctions. */
export function organicPolygons(
	values: PolygonsValues,
	seed: number,
	pool: PointPool,
	shape: Shape
): Cell[] {
	const { cellSize, organic, relaxSteps } = values;
	const spacing = cellSize * POLYGON_BLOCK_SPACING;
	const settings = { cellSize: spacing, organic: organic * JITTER_SHARE, relaxSteps };
	const cells = organicBlocks(shape, settings, seed, pool);
	return splitJunctions(cells, seed, organic, pool);
}

function splitJunctions(cells: Cell[], seed: number, organic: number, pool: PointPool): Cell[] {
	const junctions = new Map<Point, Junction>();
	const parcels = cells.map((cell) => {
		const ring = [...cell.ring];
		for (const [i, point] of ring.entries()) {
			const junction = junctions.get(point) ?? { key: `${cell.key}/${i}`, rings: [] };
			junction.rings.push(ring);
			junctions.set(point, junction);
		}
		return { key: `polygon/${cell.key}`, ring };
	});
	for (const [point, { rings, key }] of junctions) {
		if (rings.length !== 4) continue;
		const random = rng(seed, `polygons/${key}`);
		if (random() > SPLIT_CHANCE) continue;
		const cut = BASE_CUT + organic * CUT_VARIATION * random();
		openJunction(point, rings, cut, random(), pool);
	}
	return parcels;
}

function openJunction(point: Point, rings: Point[][], cut: number, bias: number, pool: PointPool) {
	// Follow shared spokes. An open fan touches the boundary and must stay pinned.
	const around = new Map(rings.map((ring) => [neighbor(ring, point, 1), ring]));
	const fan = [rings[0]];
	for (let i = 1; i < rings.length; i++) {
		const next = around.get(neighbor(fan[i - 1], point, -1));
		if (!next) return;
		fan.push(next);
	}
	if (around.get(neighbor(fan[3], point, -1)) !== fan[0]) return;
	const first = splitFan(fan, point, cut);
	const second = splitFan([...fan.slice(1), fan[0]], point, cut);
	const best = first.score + (bias - 0.5) * CUT_VARIATION > second.score ? first : second;
	if (best.score < MINIMUM_QUALITY) return;
	for (const [ring, replacement] of best.changes) {
		ring.splice(0, ring.length, ...replacement.map((vertex) => pool.weld(vertex)));
	}
}

function neighbor(ring: Ring, point: Point, step: number): Point {
	return ring[(ring.indexOf(point) + step + ring.length) % ring.length];
}

function splitFan(fan: Point[][], point: Point, cut: number) {
	const first = mix(point, center(fan[0]), cut);
	const second = mix(point, center(fan[2]), cut);
	const corners = [[first], [second, first], [second], [first, second]];
	const changes = fan.map((ring, i) => {
		const replacement = ring.flatMap((vertex) => (vertex === point ? corners[i] : [vertex]));
		return [ring, replacement] as const;
	});
	return { changes, score: Math.min(...changes.map(([, ring]) => cornerQuality(ring))) };
}
