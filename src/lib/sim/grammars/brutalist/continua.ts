/** Builds the nodal-field curtain, its floor-owned glazing and the closed load-bearing shell. */
import { hashSeed } from '../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { type FoldBounds, foldBounds, type WallFrame } from './brutalist-frame.ts';
import { curvedSeat, WALL } from './brutalist-patch.ts';
import { wallFrames } from './brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';
import { type Saddle, type SaddleGrid, saddleGrid, saddleTile } from './continua-field.ts';
import { curtainCollar, type DrumFrame } from './drum-shell.ts';
import { closeCurtain, curtainPlinth, distantCurtain, finishFold, foldSite } from './fold-roof.ts';
import { type FoldSite, type FoldWall, foldRing } from './fold-wall.ts';
import { glazingStyle, rectangle } from './monolith-reveal.ts';

type GridSize = readonly [levels: number, angles: number];
type FieldOrder = Pick<Saddle, 'y' | 'scaleY' | 'level' | 'slope'> & {
	readonly low: number;
	readonly high: number;
	readonly first: boolean;
	readonly last: boolean;
};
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
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const frames = drum ? [drum] : wallFrames(tier);
	const bounds = foldBounds(tier, design);
	const plan = curtainPlan(frames, bounds, design, lod, tier.seed);
	const { walls, bays, orders, resolution, reserve } = plan;
	const glass = lod === 2 ? 0 : bays * orders * resolution[1] * 8;
	const site = foldSite(tier, walls, reserve, glass);
	const top = foldRing(site, { y: bounds.head });
	const [ground, baseOpenings] = curtainPlinth(site, bounds, design.base, lod);
	if (lod === 2) distantCurtain(site, bounds, design.depth, top);
	else field(site, bounds, design, orders, saddleGrid(...resolution));
	closeCurtain(site, bounds, ground, top, design, drum);
	return finishFold(site, bounds, bays, lod === 2 ? 0 : baseOpenings + bays * orders);
}

function curtainPlan(
	frames: WallFrame[],
	{ base, head, floor }: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	seed: number
) {
	const [vertexCap, triangleCap] = design.limits;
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
	const span = frames[0].circle ? fieldHeight(base, head) : head - base;
	const orderCount = Math.round(span / (floor * design.order));
	const orders = Math.max(1, Math.min(24, maxOrders, orderCount));
	const modules = bays * orders;
	const choices = lod === 0 ? GRIDS : GRIDS.slice(2);
	const resolution =
		choices.find(
			(size) =>
				shell + modules * vertices(size) <= vertexCap &&
				shell + modules * triangles(size) <= triangleCap
		) ?? MIN_GRID;
	const reserve = shell + (lod === 2 ? 0 : modules * vertices(resolution));
	return { walls, bays, orders, resolution, reserve };
}

function vertices([levels, angles]: GridSize): number {
	return 4 * ((2 * levels + 1) * (angles + 1) + angles + 2) + 20 * angles + 24 * levels + 53;
}
function triangles([levels, angles]: GridSize): number {
	return 16 * levels * angles + 16 * angles + 8 * levels + 16;
}

function curtainWall(
	frame: WallFrame,
	{ depth, bay }: TierDesign,
	limit: number,
	seed: number,
	lod: FacadeLod
): FoldWall {
	const { width, party, circle } = frame;
	const pier = circle ? 0 : Math.min(width * 0.23, Math.max(1.4, depth + 0.45));
	const bays = Math.max(circle ? 12 : 1, Math.min(limit, Math.round((width - 2 * pier) / bay)));
	const count = circle && lod === 2 ? 32 : bays;
	// Plinth glass in the last pier would run through the neighboring wall at an acute corner.
	const endsOpen = frame.end.cos > -0.01;
	const pitch = (width - 2 * pier) / count;
	const stations = Array.from({ length: party ? 0 : count + 1 }, (_, i) => ({
		u: i === count ? width - pier : pier + i * pitch,
		fold: i % 2,
		opening: i < count || endsOpen
	}));
	if (!circle) stations.push({ u: width, fold: 0, opening: false });
	if (!circle) stations.unshift({ u: 0, fold: 0, opening: false });
	const glass = glazingStyle(pitch, hashSeed(seed, 'continua', frame.key));
	return { frame, stations, pitch, glass };
}

function fieldHeight(base: number, head: number): number {
	return head - base - Math.min(1.3, (head - base) * 0.2);
}

function field(
	site: FoldSite,
	{ base, head, floor }: FoldBounds,
	design: TierDesign,
	orders: number,
	grid: SaddleGrid
): void {
	const span = fieldHeight(base, head);
	const bottom = (head + base - span) / 2;
	const rise = span / orders;
	const slope = (-0.5 * design.gradient) / Math.max(floor, head - base);
	for (let order = 0; order < orders; order++) {
		const first = order === 0;
		const last = order === orders - 1;
		const start = bottom + order * rise;
		const y = start + rise / 2;
		const level = 0.55 * (design.solid - 0.8) + slope * (y - (base + head) / 2);
		const low = first ? base : start;
		const high = last ? head : start + rise;
		const course = { low, high, y, scaleY: rise / (2 * Math.PI), level, slope, first, last };
		for (const wall of site.walls) fieldOrder(site, wall, design.depth, grid, course);
	}
}

function fieldOrder(
	site: FoldSite,
	{ frame, stations, glass }: FoldWall,
	depth: number,
	grid: SaddleGrid,
	{ low, high, first, last, ...phase }: FieldOrder
): void {
	const { opaque } = site.streams;
	const end = stations.length - 1;
	for (let i = 1; i < stations.length; i++) {
		const left = stations[i - 1].u;
		const right = stations[i].u;
		const outer = rectangle(frame, { left, right, low, high });
		if (frame.party || (!frame.circle && (i === 1 || i === end))) {
			opaque.strip(outer, WALL);
			continue;
		}
		const span = frame.circle ? 1 : 0.89;
		const tile = {
			...phase,
			frame,
			u: (frame.width + (left + right - frame.width) * span) / 2,
			scaleX: ((right - left) * span) / (2 * Math.PI),
			depth: Math.min(depth, frame.clearance * 0.35, (right - left) * 0.44)
		};
		const { rim, edges } = saddleTile(opaque, tile, grid);
		// Adjacent tiles share the full phase boundary; only the outer edges meet flat concrete.
		const border = [first, !frame.circle && i === end - 1, last, !frame.circle && i === 2];
		edges.forEach((edge, j) => {
			if (!border[j]) return;
			// A straight horizontal collar uses the section normal, with no vertical field slope.
			const contour =
				frame.circle || j % 2
					? edge
					: edge.map(({ normal, ...sample }) => ({
							...sample,
							normal: normal.clone().setY(0).normalize()
						}));
			curtainCollar(opaque, frame, [outer[j], outer[(j + 1) % 4]], contour);
		});
		curvedSeat(site.streams, tile, rim, glass);
	}
}
