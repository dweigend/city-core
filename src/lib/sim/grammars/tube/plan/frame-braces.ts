/** Braced fields between neighboring posts, from bay crosses to mega-braces. */

import { groupStoreys } from '../../facade/storey-bays.ts';
import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { TUBE_COLOR, type TubeColor } from '../tube-surfaces.ts';
import { type LoadedPost, postLine } from './frame-posts.ts';
import { composedRank } from './part-composition.ts';
import { ramp, rankOf } from './part-ranks.ts';
import type { SpaceProgram } from './space-program.ts';
import type { TubeAxes } from './tube-axes.ts';

/** X-brace between two posts over one or more storeys. */
export interface Brace {
	readonly key: string;
	readonly wall: TubeWall;
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly radius: number;
	readonly storeys: number;
}

/** Storeys between two levels of brace nodes. */
interface BraceBand {
	readonly y0: number;
	readonly y1: number;
	readonly storeys: number;
}

/** Storeys of the longest brace. */
const MAX_REACH = 3;
/** Widest brace field relative to its height, and lowest field in meters. */
const MAX_FLATNESS = 6;
const MIN_HEIGHT = 1.5;

/** Braces that carry several storeys are painted as the primary load path. */
export function braceColor(storeys: number): TubeColor {
	return storeys > 1 ? TUBE_COLOR.red : TUBE_COLOR.frame;
}

/** Braced fields by rank; `braceReach` merges storeys into mega-braces one by one. */
export function planBraces(
	tier: TubeTier,
	axes: TubeAxes,
	posts: readonly LoadedPost[],
	{ slenderness }: SpaceProgram
): Brace[] {
	const { braceShare, frame, order } = axes;
	const footOf = new Map(posts.map(({ key, radii }) => [key, radii[0]]));
	// Slender towers need more bracing against wind.
	const share = braceShare * mix(0.85, 1.1, ramp(slenderness, 0.7, 3)) * ramp(frame, 0, 0.3);
	const bands = braceBands(tier, axes);
	return tier.dressed.flatMap((wall) => {
		const line = postLine(tier, wall, posts);
		return line.slice(1).flatMap(({ x: x1 }, i) => {
			const { x: x0, post } = line[i];
			const series = { kind: 'brace', key: post.key, index: i + wall.edgeIndex * 2 };
			const column = rankOf(tier, series, order);
			return bands.flatMap(({ y0, y1, storeys }, k): Brace[] => {
				const key = `${post.key}/${k}`;
				const local = rankOf(tier, { kind: 'brace-cell', key, index: i + k }, 0);
				const single = mix(column, local, (1 - order) * 0.4);
				const middle = [(x0 + x1) / 2, (y0 + y1) / 2 / tier.height] as const;
				const isFlat = x1 - x0 > (y1 - y0) * MAX_FLATNESS || y1 - y0 < MIN_HEIGHT;
				if (isFlat || composedRank(tier, 'brace', wall, middle, single) >= share) return [];
				const strength = mix(0.42, 0.8, (storeys - 1) / (MAX_REACH - 1));
				const radius = (footOf.get(post.key) ?? 0) * strength;
				return [{ key, wall, x0, x1, y0, y1, storeys, radius }];
			});
		});
	});
}

/** Borders inside a group of three storeys vanish while `braceReach` grows. */
function braceBands(tier: TubeTier, { braceReach }: TubeAxes): BraceBand[] {
	return groupStoreys(tier.storeys, MAX_REACH).flatMap(({ storeys }) => {
		const bands: BraceBand[] = [];
		for (const { y0, y1, index } of storeys) {
			const last = bands[bands.length - 1];
			const isMerged = rankOf(tier, { kind: 'reach', key: `${index}`, index }, 0.5) < braceReach;
			if (last && isMerged)
				bands[bands.length - 1] = { y0: last.y0, y1, storeys: last.storeys + 1 };
			else bands.push({ y0, y1, storeys: 1 });
		}
		return bands;
	});
}
