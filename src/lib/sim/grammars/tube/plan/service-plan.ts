/** Stage 4, flow: demand, routing, conservation of flow and atomic claims of whole networks. */

import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { endFlow } from './duct-sizes.ts';
import { isRising, planDemand } from './service-demand.ts';
import { buildGrid, type ServiceDepth } from './service-grid.ts';
import { type DuctPlan, placeNetwork, type ServiceSite } from './service-network.ts';
import { routeDemands } from './service-routing.ts';
import { planRuns } from './service-runs.ts';
import type { SpaceProgram } from './space-program.ts';
import type { WallChart } from './wall-charts.ts';

/** Flow in equivalent square meters and number of the ducts that carry it. */
export interface Exhaust {
	readonly flow: number;
	readonly tubes: number;
}

/** Everything that later stages need to know about the services. */
export interface ServicePlan {
	readonly ducts: readonly DuctPlan[];
	/** Walls and positions along them that a duct passes. */
	readonly lanes: readonly { readonly wall: TubeWall; readonly x: number }[];
	/** Air that arrives at the roof. */
	readonly exhaust: Exhaust;
}

/** Skin relief that ducts must clear in meters. */
const STANDOFF = 0.2;
/** Largest duct radius without a frame in front, and smallest one that is worth routing, in meters. */
const MAX_RADIUS = 0.46;
const MIN_RADIUS = 0.08;
/** Tolerance around the span of a run in meters. */
const LANE_REACH = 0.1;

/** Depth between skin and frame, or in front of the skin where no frame stands. */
export function serviceDepth({ exo }: TubeTier, columnRadius: number): ServiceDepth {
	const room = columnRadius > 0 ? exo - columnRadius - 0.06 : exo + 0.3;
	const limit = Math.min(MAX_RADIUS, (room - STANDOFF) / 2);
	return { z: STANDOFF + limit, limit };
}

/** Routes and places the services of a tier. */
export function planServices(site: ServiceSite, program: SpaceProgram): ServicePlan {
	const depth = serviceDepth(site.tier, site.columnRadius);
	const isExposed = site.axes.expose > 0 && depth.limit >= MIN_RADIUS;
	const ducts = isExposed
		? program.charts.flatMap((chart) => chartDucts(site, program, chart, depth))
		: [];
	const rising = ducts.filter(({ run }) => run.isTrunk && isRising(run.medium));
	const exhaust = {
		flow: rising.reduce((sum, { run }) => sum + endFlow(run), 0),
		tubes: rising.reduce((sum, { section }) => sum + section.count, 0)
	};
	return { ducts, exhaust, lanes: passedLanes(program.charts, ducts) };
}

function chartDucts(
	site: ServiceSite,
	{ clusters }: SpaceProgram,
	chart: WallChart,
	depth: ServiceDepth
): DuctPlan[] {
	const { tier, axes, transitWalls, reservations } = site;
	const grid = buildGrid(tier, chart, depth, reservations);
	if (!grid) return [];
	const isBehindTransit = !chart.isPeriodic && transitWalls.has(chart.walls[0]);
	const demands = planDemand(tier, axes, clusters, chart, isBehindTransit);
	const networks = planRuns(routeDemands(grid, demands, axes.gather));
	return networks.flatMap((network) => placeNetwork(site, grid, network));
}

/** Lanes that upright or horizontal parts of the ducts pass. */
function passedLanes(charts: readonly WallChart[], ducts: readonly DuctPlan[]) {
	return charts.flatMap(({ walls, lanes, length }) => {
		const spans = ducts
			.filter(({ wall }) => walls.includes(wall))
			.map(({ run: { points } }) => {
				const along = points.map(([s]) => s);
				return [Math.min(...along) - LANE_REACH, Math.max(...along) + LANE_REACH];
			});
		// Runs over the seam of a drum are unrolled by up to one length.
		return lanes.filter(({ s }) =>
			spans.some(([low, high]) =>
				[-length, 0, length].some((turn) => s + turn > low && s + turn < high)
			)
		);
	});
}
