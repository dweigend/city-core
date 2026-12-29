/** Places one duct network as a whole: section, ends, colors and its atomic claim. */

import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { TUBE_COLOR, type TubeColor } from '../tube-surfaces.ts';
import { groundEnd, risingEnds, type TrunkHead } from './duct-ends.ts';
import { type DuctEnd, type DuctTube, ductTubes, tubeCapsules } from './duct-geometry.ts';
import { ductSizes, fitSizes, type RunSection, runSection, sectionWidth } from './duct-sizes.ts';
import { ramp, rollOf } from './part-ranks.ts';
import type { CollectorRing } from './ring-collector.ts';
import type { RoofRoom } from './roof-rooms.ts';
import { isRising } from './service-demand.ts';
import type { ServiceGrid } from './service-grid.ts';
import type { ServiceRun } from './service-runs.ts';
import type { SpaceClaim, SpaceReservations } from './space-reservations.ts';
import type { TubeAxes } from './tube-axes.ts';
import { locate } from './wall-charts.ts';

/** Placed run with its tubes. */
export interface DuctPlan {
	readonly run: ServiceRun;
	readonly section: RunSection;
	readonly tubes: readonly DuctTube[];
	/** Missing on branches, which end in their trunk. */
	readonly end?: DuctEnd;
	readonly color: TubeColor;
	/** Stable roll for optional details. */
	readonly roll: number;
	readonly wall: TubeWall;
	/** Distance of the axes from the wall in meters. */
	readonly z: number;
}

/** What earlier stages placed around the services. */
export interface ServiceSite {
	readonly tier: TubeTier;
	readonly axes: TubeAxes;
	readonly rooms: readonly RoofRoom[];
	/** Walls that stairs or escalators cross. */
	readonly transitWalls: ReadonlySet<TubeWall>;
	/** Largest radius of a column in meters, `0` without a frame. */
	readonly columnRadius: number;
	/** Colors that the primary structure already uses. */
	readonly accents: ReadonlySet<TubeColor>;
	/** Ring that gathers rising air on lofted tiers. */
	readonly collector?: CollectorRing;
	readonly reservations: SpaceReservations;
}

/** Free width between two occupied lanes in meters. */
const LANE_GAP = 0.15;
/** Widest bundle that crosses a frame between two floor nodes in meters. */
const HEADER_WIDTH = 1.04;
/** Sections that a blocked network tries before it is dropped. */
const SHRINK = [1, 0.7, 0.45] as const;

/** Claims a whole network, or nothing: a branch never outlives its trunk. */
export function placeNetwork(
	site: ServiceSite,
	grid: ServiceGrid,
	network: readonly ServiceRun[]
): DuctPlan[] {
	const { tier, axes, reservations } = site;
	const [trunk] = network;
	const { chart, z, limit } = grid;
	const widthOf = (run: ServiceRun) => laneWidth(site, grid, run);
	const fitted = network.reduce(
		(sizes, run) => fitSizes(sizes, run, widthOf(run)),
		ductSizes(axes.tubeScale, limit)
	);
	const roll = rollOf(tier, 'network', trunk.network);
	const color = colorOf(site, trunk, roll);
	const variants = SHRINK.flatMap((shrink) => {
		const sizes = { ...fitted, section: fitted.section * shrink };
		const sections = network.map((run) => runSection(run, sizes, widthOf(run)));
		return trunkEnds(site, trunk, headOf(grid, trunk, sections[0])).map((trunkEnd) =>
			network.map((run, i): DuctPlan => {
				const [section, end] = [sections[i], run === trunk ? trunkEnd : undefined];
				const { wall } = locate(chart, run.points[run.points.length - 1][0]);
				const tubes = ductTubes(grid, run, section, end);
				return { run, section, tubes, end, color, roll, wall, z };
			})
		);
	});
	return reservations.claimFirst(variants, claimOf) ?? [];
}

/** Red, or yellow where red steel already carries the building. */
export function exhaustColor(accents: ReadonlySet<TubeColor>): TubeColor {
	return accents.has(TUBE_COLOR.red) ? TUBE_COLOR.yellow : TUBE_COLOR.red;
}

/** Width that a run may fill; bundles that turn behind a frame stay narrower. */
function laneWidth({ columnRadius }: ServiceSite, { chart }: ServiceGrid, run: ServiceRun): number {
	const width = chart.pitch - LANE_GAP;
	const [[start]] = run.points;
	const isUpright = run.points.every(([s]) => Math.abs(s - start) < 1e-6);
	return isUpright || columnRadius === 0 ? width : Math.min(width, HEADER_WIDTH);
}

/** Ground or roof ends, depending on the medium of the trunk. */
function trunkEnds(site: ServiceSite, { medium }: ServiceRun, head: TrunkHead): DuctEnd[] {
	const { tier, axes, rooms, collector } = site;
	if (!isRising(medium)) return [groundEnd(tier, head)];
	return risingEnds(tier, axes, rooms, head, collector);
}

function claimOf(network: readonly DuctPlan[]): SpaceClaim {
	const { run, end } = network[0];
	return {
		group: run.network,
		capsules: network.flatMap(({ tubes }) => tubes.flatMap(tubeCapsules)),
		joins: end?.joins ? [end.joins] : []
	};
}

function headOf({ chart }: ServiceGrid, trunk: ServiceRun, section: RunSection): TrunkHead {
	const [s, y] = trunk.points[trunk.points.length - 1];
	const radius = section.radii[section.radii.length - 1];
	return { key: trunk.network, ...locate(chart, s), y, radius, half: sectionWidth(section) / 2 };
}

/** Blue supply air turns into exhaust while trunks gather; power is yellow and water green. */
function colorOf({ axes, accents }: ServiceSite, { medium }: ServiceRun, roll: number): TubeColor {
	if (medium === 'power') return TUBE_COLOR.yellow;
	if (medium === 'water') return TUBE_COLOR.green;
	const isSupply = medium === 'air' && roll >= ramp(axes.gather, 0.3, 0.65);
	return isSupply ? TUBE_COLOR.blue : exhaustColor(accents);
}
