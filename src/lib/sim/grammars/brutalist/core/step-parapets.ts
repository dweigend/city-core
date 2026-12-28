/** Raises solid parapets along the free edges of the terraces of a stepped shell. */

import type { SurfacePoint } from './brutalist-frame.ts';
import { type BlockFace, castBlock } from './cast-block.ts';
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

/** Point of a wall at a station moved by `shift` meters along it, at a step and an elevation. */
type EdgePoint = (station: number, shift: number, step: number, y: number) => SurfacePoint;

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
	const rise = levels[line + 1] - levels[line];
	const heights = [levels[line] - FOOT, levels[line] + Math.min(HEIGHT, rise * STOREY_SHARE)];
	const at: EdgePoint = (station, shift, step, y) => {
		const { point, u } = stepPoint(map, index, station, step, y);
		return { point: point.addScaledVector(along, shift), u: u + shift };
	};
	const ends = [
		dropBeside(build, index, line, terrace, -1),
		dropBeside(build, index, line, terrace, 1)
	];
	const [start, end] = ends.map((drop, i) => (drop > low ? JOINT * (i ? -1 : 1) : 0));
	const outer = low + JOINT / unit;
	const inner = outer + WIDTH / unit;
	const face = (step: number) => rectangle(at, [from, start], [to, end], step, heights);
	castBlock(site.streams.opaque, face(outer), face(inner));
	for (const [i, drop] of ends.entries()) {
		if (drop <= inner) continue;
		// A return runs along the open side of the terrace from the front parapet to the wall.
		const [left, right] = i ? [end - WIDTH, end] : [start, start + WIDTH];
		const station = i ? to : from;
		const side = (step: number) => rectangle(at, [station, left], [station, right], step, heights);
		castBlock(site.streams.opaque, side(inner), side(drop));
	}
}

function rectangle(
	at: EdgePoint,
	left: readonly [station: number, shift: number],
	right: readonly [station: number, shift: number],
	step: number,
	[low, high]: readonly number[]
): BlockFace {
	return [
		at(...left, step, low),
		at(...right, step, low),
		at(...right, step, high),
		at(...left, step, high)
	];
}

/** Step up to which a side of a terrace is open to a deeper neighbor; its own low step if closed. */
function dropBeside(
	{ map, courses }: StepSite,
	index: number,
	line: number,
	{ from, to, low, high }: Terrace,
	side: -1 | 1
): number {
	const { first, bays } = map.walls[index];
	const bay = side < 0 ? from - 1 : to;
	// Both walls of a corner step alike, so that their parapets meet in the mitre.
	if (!map.drum && (bay < 0 || bay >= bays)) return low;
	const ring = (first + bay + map.count) % map.count;
	return Math.max(low, Math.min(high, courses[line][ring], courses[line + 1][ring]));
}
