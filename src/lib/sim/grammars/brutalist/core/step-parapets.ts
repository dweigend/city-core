/** Raises solid parapets along the free edges of the terraces of a stepped shell. */

import { castOutline } from './cast-block.ts';
import { stepPoint } from './step-chart.ts';
import type { StepSite } from './step-fronts.ts';

/** Height, thickness and smallest terrace of a parapet in meters. */
const HEIGHT = 1;
const WIDTH = 0.18;
const MIN_TERRACE = 0.6;
/** Largest share of the storey behind it that a parapet hides. */
const STOREY_SHARE = 0.34;
/** Shadow joint in meters that keeps a parapet off the plane of the wall below it. */
const JOINT = 0.03;
/** Depth in meters by which a parapet sinks into its terrace. */
const FOOT = 0.02;

/** Terrace of equal bays on one storey line, in steps. */
interface Terrace {
	readonly from: number;
	readonly to: number;
	readonly low: number;
	readonly high: number;
}

/** What lies beside one end of a terrace. */
interface ParapetEnd {
	/** Step up to which the side is open to a deeper neighbor; the low step of the terrace if closed. */
	readonly drop: number;
	/** Whether the parapet of the neighbor continues in the same plane. */
	readonly shared: boolean;
}

/** Corner of a parapet in plan: `shift` meters beside a station, at a step. */
type PlanCorner = readonly [station: number, shift: number, step: number];

/** Lines every terrace of the shell; the crown carries a parapet of its own. */
export function terraceParapets(build: StepSite): number {
	const { map } = build;
	for (const [index, { frame }] of map.walls.entries()) {
		if (frame.party) continue;
		for (const line of map.rows.keys())
			terraces(build, index, line).forEach((terrace) => {
				parapet(build, index, line, terrace);
			});
	}
	return 0;
}

function terraces({ map, courses }: StepSite, index: number, line: number): Terrace[] {
	const { first, bays } = map.walls[index];
	const found: Terrace[] = [];
	for (let bay = 0; bay < bays; bay++) {
		const low = courses[line][first + bay];
		const high = courses[line + 1][first + bay];
		if ((high - low) * map.unit < MIN_TERRACE) continue;
		const last = found[found.length - 1];
		if (last?.to === bay && last.low === low && last.high === high)
			found[found.length - 1] = { ...last, to: bay + 1 };
		else found.push({ from: bay, to: bay + 1, low, high });
	}
	return found;
}

function parapet(build: StepSite, index: number, line: number, terrace: Terrace): void {
	const { map, site } = build;
	const { levels, unit, walls } = map;
	const { along } = walls[index].frame;
	const { from, to, low } = terrace;
	const [left, right] = [from - 1, to].map((bay) => parapetEnd(build, index, line, terrace, bay));
	const outer = low + JOINT / unit;
	const inner = outer + WIDTH / unit;
	// A return runs along an open side of the terrace from the front parapet to the wall.
	const side = ({ drop }: ParapetEnd, station: number, shift: number, web: number): PlanCorner[] =>
		drop > inner
			? [
					[station, shift, drop],
					[station, shift + web, drop],
					[station, shift + web, inner]
				]
			: [[station, shift, inner]];
	const [start, end] = [left, right].map(({ drop }, i) => (drop > low ? JOINT * (i ? -1 : 1) : 0));
	const plan: PlanCorner[] = [
		[from, start, outer],
		[to, end, outer],
		...side(right, to, end, -WIDTH),
		...side(left, from, start, WIDTH).reverse()
	];
	const height = Math.min(HEIGHT, (levels[line + 1] - levels[line]) * STOREY_SHARE);
	const [foot, crest] = [levels[line] - FOOT, levels[line] + height].map((y) =>
		plan.map(([station, shift, step]) => {
			const { point, u } = stepPoint(map, index, station, step, y);
			return { point: point.addScaledVector(along, shift), u: u + shift };
		})
	);
	// The second corner starts the right end of the front, and the last one its left end.
	const shared = (i: number) => (i === 1 && right.shared) || (i === plan.length - 1 && left.shared);
	castOutline(site.streams.opaque, foot, crest, shared);
}

/** Reads the bay beside a terrace, which may lie on the next wall or across the seam of a drum. */
function parapetEnd(
	{ map, courses }: StepSite,
	index: number,
	line: number,
	{ low, high }: Terrace,
	bay: number
): ParapetEnd {
	const { first, bays } = map.walls[index];
	const ring = (first + bay + map.count) % map.count;
	const [foot, head] = [courses[line][ring], courses[line + 1][ring]];
	const shared = foot === low && (head - foot) * map.unit >= MIN_TERRACE;
	// Both walls of a corner step alike, so that their parapets meet in the mitre.
	if (!map.drum && (bay < 0 || bay >= bays)) return { drop: low, shared };
	return { drop: Math.max(low, Math.min(high, foot, head)), shared };
}
