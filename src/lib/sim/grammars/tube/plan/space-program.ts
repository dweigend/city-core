/** Stage 1, space: a seeded program of bands, clusters and cells behind every facade chart. */

import { ringSignedArea2 } from '../../../envelope/ring-mitre.ts';
import { clamp, divideBays, type StoreyBand } from '../../facade/storey-bays.ts';
import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { roofDepth } from '../core/wall-rays.ts';
import { rankOf, rollOf, type SeriesKey } from './part-ranks.ts';
import { divideBands, type StoreyBandGroup } from './storey-groups.ts';
import type { TubeAxes } from './tube-axes.ts';
import { chartWalls, type WallChart } from './wall-charts.ts';

/** Use of a cluster; it drives demand, glazing and louvers. */
export type ClusterUse = 'office' | 'atrium' | 'workshop' | 'mechanical';

/** One bay of one storey on one wall. */
export interface Cell {
	/** Stable name within the tier. */
	readonly key: string;
	readonly wall: TubeWall;
	/** Position of the bay along the chart. */
	readonly column: number;
	readonly x0: number;
	readonly x1: number;
	readonly storey: StoreyBand;
	readonly use: ClusterUse;
	/** Houses the plant of the building behind louvers. */
	readonly isPlant: boolean;
}

/** Bays of one use over the storeys of one band. */
export interface Cluster {
	readonly key: string;
	readonly chart: WallChart;
	readonly use: ClusterUse;
	readonly index: number;
	/** Chart position of the center in meters. */
	readonly s: number;
	/** Storeys of the band. */
	readonly storeys: readonly StoreyBand[];
	readonly cells: readonly Cell[];
	/** Served floor area in square meters. */
	readonly area: number;
}

/** Spatial program of a tier. */
export interface SpaceProgram {
	readonly charts: readonly WallChart[];
	readonly clusters: readonly Cluster[];
	/** Floor area of the whole tier in square meters. */
	readonly floorArea: number;
	/** Height relative to the narrowest roof depth. */
	readonly slenderness: number;
}

/** Bay of a wall on a chart. */
interface Column {
	readonly wall: TubeWall;
	readonly x0: number;
	readonly x1: number;
	readonly s: number;
}

/** Consecutive columns of one cluster. */
interface ColumnGroup {
	readonly start: number;
	readonly count: number;
}

/** Deepest floor strip that a facade serves in meters. */
const SERVED_DEPTH = 9;
/** Longest cluster in bays. */
const MAX_CLUSTER = 3;
/** Plant this small fits behind a facade cell, if hung rooms claim at least this share. */
const INNER_PLANT = { expose: 0.25, infill: 0.35 } as const;

/** Whether a light roof stays free, because a cell of the top storey houses the plant. */
export function hasInnerPlant({ expose, infill }: TubeAxes): boolean {
	return expose < INNER_PLANT.expose && infill > INNER_PLANT.infill;
}

/** Plans the program of a tier; `order` repeats the partition from band to band. */
export function planProgram(tier: TubeTier, axes: TubeAxes): SpaceProgram {
	const charts = chartWalls(tier, axes.bay);
	const bands = divideBands(tier);
	const planned = charts.flatMap((chart) => clusterChart(tier, axes, chart, bands));
	const clusters = hasInnerPlant(axes) && !tier.isCovered ? housePlant(tier, planned) : planned;
	const depths = tier.dressed.map((wall) => roofDepth(tier, wall, wall.width / 2));
	const narrowest = Math.min(...depths.filter(Number.isFinite), tier.height * 4);
	const floor = Math.abs(ringSignedArea2(tier.volume.ring)) / 2;
	return {
		charts,
		clusters,
		floorArea: floor * tier.storeys.length * (tier.loft?.fullness ?? 1),
		slenderness: tier.height / narrowest
	};
}

/** Depth of the floor strip behind the middle of a wall in meters. */
export function servedDepth(tier: TubeTier, wall: TubeWall): number {
	return clamp(roofDepth(tier, wall, wall.width / 2) / 2, 1, SERVED_DEPTH);
}

/** Moves the plant into a seeded cell of the top storey. */
function housePlant(tier: TubeTier, clusters: readonly Cluster[]): Cluster[] {
	const top = tier.storeys.length - 1;
	const rollBy = ({ key }: Cell) => rollOf(tier, 'inner-plant', key);
	const [plant] = clusters
		.flatMap(({ cells }) => cells.filter(({ storey }) => storey.index === top))
		.toSorted((a, b) => rollBy(a) - rollBy(b));
	return clusters.map((cluster) => ({
		...cluster,
		cells: cluster.cells.map(
			(cell): Cell => (cell === plant ? { ...cell, use: 'mechanical', isPlant: true } : cell)
		)
	}));
}

function clusterChart(
	tier: TubeTier,
	{ bay, order }: TubeAxes,
	chart: WallChart,
	bands: readonly StoreyBandGroup[]
): Cluster[] {
	const columns = columnsOf(chart, bay);
	return bands.flatMap((band) => {
		// Ordered buildings stack equal clusters, others shift them from band to band.
		const isStacked = rollOf(tier, 'stack', `${chart.key}/${band.index}`) < order;
		const layout = `${chart.key}/${isStacked ? 'stack' : band.index}`;
		return partition(tier, layout, columns.length).map(({ start, count }, index): Cluster => {
			const key = `${chart.key}/${band.index}/${start}`;
			const series = { kind: 'program', key, index: index + band.index * 2 };
			const use = useOf(tier, series, order, band);
			const members = columns.slice(start, start + count);
			const cells = members.flatMap(({ wall, x0, x1 }, k) =>
				band.storeys.map((storey): Cell => {
					const name = `${chart.key}/${start + k}/${storey.index}`;
					return { key: name, wall, column: start + k, x0, x1, storey, use, isPlant: false };
				})
			);
			const area = cells.reduce((sum, { wall, x0, x1 }) => {
				return sum + (x1 - x0) * servedDepth(tier, wall);
			}, 0);
			const s = (members[0].s + members[count - 1].s) / 2;
			return { key, chart, use, index, s, storeys: band.storeys, cells, area };
		});
	});
}

function columnsOf({ walls, starts }: WallChart, bay: number): Column[] {
	return walls.flatMap((wall, i) =>
		divideBays(wall, bay).map((span): Column => {
			const [x0, x1] = [clamp(span.x0, 0, wall.width), clamp(span.x1, 0, wall.width)];
			return { wall, x0, x1, s: starts[i] + (x0 + x1) / 2 };
		})
	);
}

/** Cuts a row of bays into clusters of one to three. */
function partition(tier: TubeTier, layout: string, length: number): ColumnGroup[] {
	const groups: ColumnGroup[] = [];
	for (let start = 0; start < length; ) {
		const roll = rollOf(tier, 'cluster', `${layout}/${start}`);
		const count = Math.min(length - start, 1 + Math.floor(roll * MAX_CLUSTER));
		groups.push({ start, count });
		start += count;
	}
	return groups;
}

function useOf(
	tier: TubeTier,
	series: SeriesKey,
	order: number,
	{ isBase, isTop }: StoreyBandGroup
): ClusterUse {
	const rank = rankOf(tier, series, order);
	const offices = mix(0.4, 0.62, order);
	if (rank < offices) return isBase && rank < offices / 2 ? 'atrium' : 'office';
	const rest = (rank - offices) / (1 - offices);
	if (rest < 0.34) return isTop ? 'mechanical' : 'atrium';
	return rest < 0.75 ? 'workshop' : 'mechanical';
}
