/** Builds the nodal-field curtain, its floor-owned glazing and the closed load-bearing shell. */
import type { Envelope } from '../../envelope/envelope.ts';
import { hashSeed } from '../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { type FoldBounds, foldBounds, type WallFrame, wallFrames } from './brutalist-frame.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { collar, curvedSeat, WALL } from './brutalist-patch.ts';
import { BRUTALIST_LIMITS } from './brutalist-writer.ts';
import { type SaddleGrid, saddleGrid, saddleTile } from './continua-field.ts';
import type { DrumFrame } from './drum-shell.ts';
import { closeCurtain, curtainPlinth, distantCurtain, finishFold, foldSite } from './fold-roof.ts';
import { type FoldSite, type FoldWall, foldRing } from './fold-wall.ts';
import { glazingStyle, rectangle } from './monolith-reveal.ts';

type GridSize = readonly [levels: number, angles: number];
const GRIDS: readonly GridSize[] = [
	[6, 6],
	[4, 5],
	[2, 4],
	[2, 3],
	[1, 3]
];
const MIN_GRID = GRIDS[4];

/** Builds either straight wall fields or the periodic cylindrical curtain. */
export function buildContinua(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const frames = drum ? [drum] : wallFrames(envelope);
	const bounds = foldBounds(envelope, design);
	const plan = curtainPlan(frames, bounds, design, lod, envelope.seed);
	const { walls, bays, orders, resolution, reserve } = plan;
	const glass = lod === 2 ? 0 : bays * orders * resolution[1] * 8;
	const site = foldSite(envelope, walls, reserve, glass);
	const top = foldRing(site, { y: bounds.head });
	const [ground, baseOpenings] = curtainPlinth(site, bounds, design.base, lod);
	if (lod === 2) distantCurtain(site, bounds, design.depth, top);
	else field(site, bounds, design, orders, saddleGrid(...resolution));
	closeCurtain(site, bounds, ground, top, design.cores, drum);
	return finishFold(site, bounds, lod, bays, lod === 2 ? 0 : baseOpenings + bays * orders);
}

function curtainPlan(
	frames: WallFrame[],
	{ base, head, floor }: FoldBounds,
	design: BrutalistParams,
	lod: FacadeLod,
	seed: number
) {
	const [vertexCap, triangleCap] = BRUTALIST_LIMITS[lod];
	const limit = Math.max(1, Math.min(24, Math.floor(triangleCap / (200 * frames.length))));
	const walls = frames.map((frame) => curtainWall(frame, design, limit, seed, lod));
	const bays = walls.reduce(
		(sum, { frame, stations }) =>
			sum + (frame.party ? 0 : stations.length - (frame.circle ? 1 : 3)),
		0
	);
	const shell = walls.reduce((sum, { stations }) => sum + stations.length * 38 + 115, 0);
	const maxOrders = Math.floor(
		Math.min(
			(vertexCap - shell) / vertices(MIN_GRID),
			(triangleCap - shell) / triangles(MIN_GRID)
		) / Math.max(1, bays)
	);
	const orders = Math.max(
		1,
		Math.min(24, maxOrders, Math.round((head - base) / (floor * design.order)))
	);
	const modules = bays * orders;
	const choices = lod === 0 ? GRIDS : GRIDS.slice(2);
	const resolution =
		choices.find(
			(size) =>
				shell + modules * vertices(size) <= vertexCap &&
				shell + modules * triangles(size) <= triangleCap
		) ?? MIN_GRID;
	return {
		walls,
		bays,
		orders,
		resolution,
		reserve: shell + (lod === 2 ? 0 : modules * vertices(resolution))
	};
}

function vertices([levels, angles]: GridSize): number {
	return 4 * ((2 * levels + 1) * (angles + 1) + angles + 2) + 20 * angles + 24 * levels + 53;
}
function triangles([levels, angles]: GridSize): number {
	return 16 * levels * angles + 16 * angles + 8 * levels + 16;
}

function curtainWall(
	frame: WallFrame,
	{ depth, bay }: BrutalistParams,
	limit: number,
	seed: number,
	lod: FacadeLod
): FoldWall {
	const { width, party, circle } = frame;
	const pier = circle ? 0 : Math.min(width * 0.23, Math.max(1.4, depth + 0.45));
	const bays = Math.max(circle ? 12 : 1, Math.min(limit, Math.round((width - 2 * pier) / bay)));
	const count = circle && lod === 2 ? 32 : bays;
	const pitch = (width - 2 * pier) / count;
	const stations = Array.from({ length: party ? 0 : count + 1 }, (_, i) => ({
		u: i === count ? width - pier : pier + i * pitch,
		fold: i % 2,
		opening: true
	}));
	if (!circle) stations.push({ u: width, fold: 0, opening: false });
	if (!circle) stations.unshift({ u: 0, fold: 0, opening: false });
	return {
		frame,
		stations,
		pitch,
		glass: glazingStyle(pitch, hashSeed(seed, 'continua', frame.key))
	};
}

function field(
	site: FoldSite,
	{ base, head, datum, floor }: FoldBounds,
	design: BrutalistParams,
	orders: number,
	grid: SaddleGrid
): void {
	const rise = (head - base) / orders;
	const slope = (-0.5 * design.gradient) / (head - base);
	let low = base;
	for (let order = 0; order < orders; order++) {
		const end = base + (order + 1) * rise;
		const boundary = datum + floor * Math.round((end - datum) / floor);
		const high =
			order === orders - 1
				? head
				: Math.min(end + rise * 0.24, Math.max(end - rise * 0.24, boundary));
		const middle = (low + high) / 2;
		const joint = datum + floor * Math.round((middle - datum) / floor);
		const y = Math.abs(joint - middle) < (high - low) * 0.18 ? joint : middle;
		const level = 0.55 * (design.solid - 0.8) + slope * (y - (base + head) / 2);
		for (const wall of site.walls)
			fieldOrder(site, wall, design.depth, grid, [low, high, y, level, slope]);
		low = high;
	}
}

function fieldOrder(
	site: FoldSite,
	{ frame, stations, glass }: FoldWall,
	depth: number,
	grid: SaddleGrid,
	[low, high, y, level, slope]: readonly number[]
): void {
	const { opaque } = site.streams;
	for (let i = 1; i < stations.length; i++) {
		const left = stations[i - 1].u;
		const right = stations[i].u;
		const outer = rectangle(frame, { left, right, low, high });
		if (frame.party || (!frame.circle && (i === 1 || i === stations.length - 1))) {
			opaque.strip(outer, WALL);
			continue;
		}
		const tile = {
			frame,
			u: (left + right) / 2,
			y,
			scaleX: ((right - left) * 0.87) / (2 * Math.PI),
			scaleY: (0.83 * Math.min(y - low, high - y)) / Math.PI,
			level,
			slope,
			depth: Math.min(depth, frame.clearance * 0.35, (right - left) * 0.44)
		};
		const { rim, edges } = saddleTile(opaque, tile, grid);
		for (const [j, edge] of edges.entries()) collar(opaque, outer[j], outer[(j + 1) % 4], edge);
		curvedSeat(site.streams, tile, rim, glass);
	}
}
