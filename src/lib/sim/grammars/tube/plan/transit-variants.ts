/** Chooses the element of a circulation spot and the more compact ones that may replace it. */

import { clamp, divideBays } from '../../facade/storey-bays.ts';
import type { CirculationSite } from '../core/circulation-sites.ts';
import type { TubeTier } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { LANDING } from '../kit/stair-kit.ts';
import { planEscalator } from './escalator-path.ts';
import { ramp, rollOf } from './part-ranks.ts';
import type { StairTransit, TransitPlan, TransitSpot } from './transit-plan.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Clearance between the exoskeleton axis and circulation in meters. */
export const TRANSIT_GAP = 0.5;
/** Runs at which drums turn into stairs and stairs into escalators. */
const KINDS = { stair: 0.3, escalator: 0.72 } as const;
/** Amount by which elements change their kind before or after each other. */
const KIND_SPREAD = 0.16;
/** Shortest flight along the wall in meters. */
const MIN_FLIGHT = 2.6;

/** Preferred element of a spot, followed by its replacements. */
export function transitVariants(
	tier: TubeTier,
	axes: TubeAxes,
	spot: TransitSpot,
	levels: readonly number[]
): TransitPlan[] {
	const { wall } = spot.site;
	const shift = (rollOf(tier, 'transit-kind', spot.key) - 0.5) * KIND_SPREAD;
	const run = axes.run + shift;
	const base = { key: `transit/${spot.key}`, wall, levels, z: tier.exo + TRANSIT_GAP };
	const drum: TransitPlan = { ...base, ...drumOf(tier, axes, spot, base.z) };
	if (wall.facets > 1 || run < KINDS.stair) return [drum];
	const stair = stairOf(axes, spot);
	const compact: TransitPlan[] = stair ? [{ ...base, ...stair }, drum] : [drum];
	const escalator = run < KINDS.escalator ? undefined : planEscalator(tier, axes, spot, base.z);
	return escalator ? [{ ...base, ...escalator }, ...compact] : compact;
}

function drumOf(tier: TubeTier, axes: TubeAxes, { site, side, key }: TransitSpot, z: number) {
	const radius = mix(1.65, 1.35, ramp(axes.run, 0, 0.5));
	const isService = rollOf(tier, 'drum', key) < axes.expose * 1.25;
	const inset = radius + 0.3;
	const target = side === 0 ? site.x0 + inset : site.x1 - inset;
	const isRound = site.wall.facets > 1;
	const x = isRound ? site.wall.width / 2 : nearestBay(axes, site, target, inset);
	return { kind: 'drum', x, radius, isService, z: z + radius } as const;
}

/** Stair whose landings meet the wall in the middle of two bays, clear of all columns. */
function stairOf({ bay, run }: TubeAxes, { site, side }: TransitSpot): StairTransit | undefined {
	const { wall, x0, x1 } = site;
	const bays = divideBays(wall, bay);
	const centers = bays
		.map(({ x }) => x)
		.filter((x) => x - LANDING / 2 >= x0 && x + LANDING / 2 <= x1);
	const wanted = mix(MIN_FLIGHT, MIN_FLIGHT * 2, clamp(run, 0, 1)) + LANDING;
	const step = Math.max(1, Math.ceil(wanted / (wall.width / bays.length)));
	const offset = Math.min(1, Math.max(0, centers.length - 1 - step));
	const from = side === 0 ? offset : centers.length - 1 - step - offset;
	const [start, end] = [centers[from], centers[from + step]];
	if (start === undefined || end === undefined) return undefined;
	return { kind: 'stair', x0: start - LANDING / 2, x1: end + LANDING / 2 };
}

/** Middle of the bay closest to `target` that keeps the element inside its site. */
function nearestBay(
	{ bay }: TubeAxes,
	{ wall, x0, x1 }: CirculationSite,
	target: number,
	inset: number
): number {
	const centers = divideBays(wall, bay).map(({ x }) => x);
	const free = centers.filter((x) => x - inset >= x0 - 0.5 && x + inset <= x1 + 0.5);
	const distance = (x: number) => Math.abs(x - target);
	return free.toSorted((a, b) => distance(a) - distance(b))[0] ?? (x0 + x1) / 2;
}
