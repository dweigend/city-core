/** Detail of the brick wave that the triangle budget of one storey bay pays for. */

import { type FrameWall, triangleShare } from '../core/eco-frame.ts';
import { clamp } from '../core/eco-layout.ts';

/** Subdivision of one storey bay. */
export interface WaveDetail {
	/** Triangles available without the thermal wall. */
	readonly room: number;
	/** Cross-sections along a masonry bay. */
	readonly sections: number;
	/** Corbelled courses below the front. */
	readonly courses: number;
	/** Bricks in a porous spandrel. */
	readonly studs: number;
}

/** Combinations of cross-sections and courses, richest first. */
const STAGES = [
	[8, 4],
	[6, 3],
	[5, 3],
	[4, 2]
] as const;
const STUD_RANGE = [10, 48] as const;
/** Triangles of a modeled window at LOD 0. */
const WINDOW = 26;
/** The ground floor counts toward the share of a bay but leaves its triangles to the facade. */
const GROUND_BONUS = [1.28, 1.05, 1] as const;

/** Distributes the budget: curves first, then as many bricks as the rest allows. */
export function planDetail(frame: FrameWall): WaveDetail {
	const { context, tier, bays } = frame;
	const bay = { width: bays[0].width, height: tier.facadeStoreys[0].height };
	const room =
		triangleShare(frame, bay) * GROUND_BONUS[context.lod] - (context.lod === 0 ? WINDOW : 0);
	if (context.lod > 0) return { room, sections: room > 34 ? 4 : 3, courses: 1, studs: 0 };
	// Two studs per bay on average, because every other bay has none.
	const costOf = ([sections, courses]: readonly [number, number]) =>
		sections * (4 * courses + 11) + 7;
	const stage = STAGES.find((entry) => costOf(entry) + 2 * STUD_RANGE[0] <= room) ?? STAGES[3];
	const [sections, courses] = stage;
	const studs = clamp(Math.floor((room - costOf(stage)) / 2), ...STUD_RANGE);
	return { room, sections, courses, studs };
}
