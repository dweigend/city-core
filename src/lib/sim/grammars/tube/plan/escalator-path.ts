/** Route of a glazed escalator: whole floors only, level landings and strict corner margins. */

import { clamp, divideBays } from '../../facade/storey-bays.ts';
import { floorLevels } from '../core/circulation-sites.ts';
import type { Point, TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { ESCALATOR_LIFT } from '../kit/escalator-kit.ts';
import { BRIDGE_HALF } from '../kit/shaft-kit.ts';
import { ramp } from './part-ranks.ts';
import type { EscalatorTransit, TransitSpot } from './transit-plan.ts';
import type { TubeAxes } from './tube-axes.ts';

/** First position from `x` on where a bridge passes between two columns. */
type BridgeSearch = (x: number, gain?: number) => number | undefined;

/** Position along the climbing direction and height. */
type RoutePoint = readonly [along: number, y: number];

/** Start, end and slope of a climb in climbing direction. */
interface ClimbSpec {
	readonly foot: number;
	readonly limit: number;
	/** Horizontal meters per meter of rise. */
	readonly slope: number;
}

const RADIUS = 1.3;
/** Horizontal meters per meter of rise at the start and at the end of the `run` axis. */
const SLOPES = [1.3, 1.8] as const;
/** Share of each floor run that stays level. */
const LANDING_SHARE = 0.3;
/** Shortest level run at the upper end, with room for the bridge into the building. */
const EXIT_LANDING = 1.8;
/** Free distance between the tube wall and both ends of its wall. */
const CORNER_CLEARANCE = 0.3;
/** Distance between a bridge axis and the bay borders, where columns stand, in meters. */
const COLUMN_CLEARANCE = 1.25;
/** Fewest floors that justify an escalator. */
const MIN_FLOORS = 2;

/** Plans the tube from one end of the site; `undefined` when it cannot reach two floors. */
export function planEscalator(
	tier: TubeTier,
	{ bay, run }: TubeAxes,
	{ site, side }: TransitSpot,
	z: number
): (EscalatorTransit & { readonly z: number }) | undefined {
	const { wall } = site;
	const margin = RADIUS + CORNER_CLEARANCE;
	const [low, high] = [Math.max(site.x0, margin), Math.min(site.x1, wall.width - margin)];
	// The route is planned in climbing direction and mirrored for the other end.
	const mirrored = (x: number) => (side === 0 ? x : wall.width - x);
	const [start, limit] = side === 0 ? [low, high] : [wall.width - high, wall.width - low];
	const bridgeAt = bridgeSearch(wall, bay, mirrored);
	const foot = bridgeAt(start + BRIDGE_HALF);
	if (foot === undefined) return undefined;
	// The tube must not rise above the roof from a shallow top floor.
	const levels = floorLevels(tier).filter((y) => tier.height - y >= RADIUS * 2);
	const slope = mix(...SLOPES, ramp(run, 0.6, 1));
	const { route, exit, floors } = climb(levels, { foot, limit, slope }, bridgeAt);
	if (floors < MIN_FLOORS) return undefined;
	const axis = z + RADIUS;
	// Slim hangers pass closer to the columns than bridges.
	const hangers = route
		.filter((_, i) => i % 2 === 0)
		.map(([along]) => bridgeAt(along, BRIDGE_HALF - 0.1) ?? along)
		.map((along): Point => [mirrored(along), heightAt(route, along), axis]);
	return {
		kind: 'escalator',
		path: route.map(([along, y]): Point => [mirrored(along), y, axis]),
		hangers,
		bridges: [mirrored(foot), mirrored(exit)],
		radius: RADIUS,
		z: axis
	};
}

function bridgeSearch(wall: TubeWall, bay: number, mirrored: (x: number) => number): BridgeSearch {
	const bays = divideBays(wall, bay)
		.map(({ x, width }) => ({ center: mirrored(x), slack: width / 2 - COLUMN_CLEARANCE }))
		.toSorted((a, b) => a.center - b.center);
	return (x, gain = 0) => {
		const host = bays.find(({ center, slack }) => center + slack + gain >= x);
		return host && Math.max(x, host.center - host.slack - gain);
	};
}

/** Climbs floor by floor while the exit bridge still fits before the limit of the wall. */
function climb(
	levels: readonly number[],
	{ foot, limit, slope }: ClimbSpec,
	bridgeAt: BridgeSearch
): { readonly route: readonly RoutePoint[]; readonly exit: number; readonly floors: number } {
	const lift = RADIUS * ESCALATOR_LIFT;
	const route: RoutePoint[] = [[foot - BRIDGE_HALF, levels[0] + lift]];
	let [x, exit, floors] = [foot + BRIDGE_HALF, 0, 0];
	for (let i = 1; i < levels.length; i++) {
		const end = x + (levels[i] - levels[i - 1]) * slope;
		const bridge = bridgeAt(end + EXIT_LANDING - BRIDGE_HALF);
		if (bridge === undefined || bridge + BRIDGE_HALF > limit) break;
		const level = x + (end - x) * LANDING_SHARE;
		route.push([level, levels[i - 1] + lift], [end, levels[i] + lift]);
		[x, exit, floors] = [end, bridge, floors + 1];
	}
	route.push([exit + BRIDGE_HALF, route[route.length - 1][1]]);
	return { route, exit, floors };
}

/** Height of a rising polyline at a position along the wall. */
function heightAt(route: readonly RoutePoint[], x: number): number {
	const next = route.findIndex(([along]) => along >= x);
	const i = Math.max(1, next);
	const [[ax, ay], [bx, by]] = [route[i - 1], route[i]];
	return mix(ay, by, clamp((x - ax) / (bx - ax), 0, 1));
}
