/** Stage 2, load: exoskeleton posts whose sections follow the floors and rooms that they carry. */

import { clamp } from '../../facade/storey-bays.ts';
import { exoPosts, exoSpan } from '../core/exo-spans.ts';
import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { mitredEnd } from '../core/wall-frame.ts';
import { ramp, rankOf } from './part-ranks.ts';
import { servedDepth } from './space-program.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Column of the exoskeleton with its load path down to the foot of the tier. */
export interface Post {
	readonly key: string;
	readonly wall: TubeWall;
	readonly x: number;
	/** Stands at the start of its wall and also carries the end of the previous one. */
	readonly isCorner: boolean;
}

/** Post at a position of a wall; the last one may belong to the next wall. */
export interface PostSpot {
	readonly x: number;
	readonly post: Post;
}

/** Post with the sections that follow from its accumulated loads. */
export interface LoadedPost extends Post {
	/** Radius of every storey in meters, from the bottom storey up. */
	readonly radii: readonly number[];
}

/** Room that hangs between two posts and adds to their loads. */
export interface HungLoad {
	readonly wall: TubeWall;
	readonly x: number;
	readonly storey: number;
	/** Equivalent floor area in square meters. */
	readonly area: number;
}

/** Column radius in meters per square root of the carried floor area. */
const SECTION = 0.0125;
/** Largest column radius in meters and relative to the exoskeleton offset. */
const MAX_COLUMN = 0.46;
const MAX_SHARE = 0.36;
/** Smallest foot radius in meters. */
const MIN_FOOT = 0.07;
/** Share of the posts that remains under mega-braces. */
const MEGA_POSTS = 0.45;
/** Loads taper no further than this share of the foot radius. */
const MIN_TAPER = 0.55;
/** Resolution of the halving order. */
const HALVINGS = 64;

/** Largest column radius that fits in front of the services. */
export function columnLimit({ exo }: TubeTier): number {
	return Math.min(MAX_COLUMN, exo * MAX_SHARE);
}

/** Posts that the frame intensity calls for, corners first, then by halving the spans. */
export function planPosts(tier: TubeTier, { bay, frame, braceReach, order }: TubeAxes): Post[] {
	const isDrum = tier.dressed.some(({ facets }) => facets > 1);
	const share = ramp(frame, 0.02, 0.55) * (isDrum ? 1 : mix(1, MEGA_POSTS, braceReach));
	if (share === 0) return [];
	return tier.dressed.flatMap((wall) => {
		const spots = postSpots(tier, wall, bay);
		return spots.flatMap(({ key, x }, index): Post[] => {
			const isRound = wall.facets > 1;
			const position = isRound ? wall.edgeIndex / wall.facets : index / spots.length;
			const isEnd = !isRound && (index === 0 || (!wall.joints.end && index === spots.length - 1));
			const chance = rankOf(tier, { kind: 'post', key, index }, 0);
			const inner = halvingRank(position) + (chance - 0.5) * (1 - order) * 0.4;
			if ((isEnd ? chance * 0.3 : inner) >= share) return [];
			return [{ key, wall, x, isCorner: index === 0 && wall.joints.start }];
		});
	});
}

/** Posts of a wall from start to end, including the shared corner of the next wall. */
export function postLine(tier: TubeTier, wall: TubeWall, posts: readonly Post[]): PostSpot[] {
	const own = posts.filter((post) => post.wall === wall).map((post) => ({ x: post.x, post }));
	const next = tier.walls[(tier.walls.indexOf(wall) + 1) % tier.walls.length];
	const corner = posts.find((post) => post.wall === next && post.isCorner);
	if (!wall.joints.end || !corner) return own;
	return [...own, { x: mitredEnd(wall, 'end', tier.exo), post: corner }];
}

/** Sizes every section by the root of its load; posts without a neighbor carry nothing and drop. */
export function loadPosts(
	tier: TubeTier,
	{ frame, tubeScale }: TubeAxes,
	posts: readonly Post[],
	hung: readonly HungLoad[]
): LoadedPost[] {
	const loads = accumulateLoads(tier, posts, hung);
	const heaviest = Math.max(1, ...loads.flat());
	const section = SECTION * tubeScale * mix(0.75, 1.25, frame);
	const scale = Math.min(section, columnLimit(tier) / Math.sqrt(heaviest));
	return posts.flatMap((post, i): LoadedPost[] => {
		if (loads[i][0] <= 0) return [];
		const foot = Math.max(MIN_FOOT, scale * Math.sqrt(loads[i][0]));
		const radii = loads[i].map((load) => clamp(scale * Math.sqrt(load), foot * MIN_TAPER, foot));
		return [{ ...post, radii }];
	});
}

/** Carried floor area of every post below every storey, from the bottom storey up. */
function accumulateLoads(
	tier: TubeTier,
	posts: readonly Post[],
	hung: readonly HungLoad[]
): number[][] {
	const count = tier.storeys.length;
	const floors = new Map(posts.map((post) => [post, 0]));
	const rooms = new Map(posts.map((post) => [post, new Array<number>(count).fill(0)]));
	for (const wall of tier.dressed) {
		const line = postLine(tier, wall, posts);
		const depth = servedDepth(tier, wall);
		line.slice(1).forEach(({ x, post }, i) => {
			const half = ((x - line[i].x) * depth) / 2;
			for (const end of [line[i].post, post]) floors.set(end, (floors.get(end) ?? 0) + half);
		});
		for (const load of hung.filter((room) => room.wall === wall)) hangRoom(rooms, line, load);
	}
	return posts.map((post) => {
		const floor = floors.get(post) ?? 0;
		return (rooms.get(post) ?? []).map((room, k) => room + floor * (count - k));
	});
}

/** Hands half of a room to each neighboring post, in its own storey and all storeys below. */
function hangRoom(
	rooms: ReadonlyMap<Post, number[]>,
	line: readonly PostSpot[],
	{ x, storey, area }: HungLoad
): void {
	const after = line.findIndex((spot) => spot.x > x);
	if (after < 1) return;
	for (const { post } of line.slice(after - 1, after + 1)) {
		const loads = rooms.get(post) ?? [];
		for (let k = 0; k <= storey; k++) loads[k] += area / 2;
	}
}

function postSpots({ exo }: TubeTier, wall: TubeWall, bay: number) {
	if (wall.facets === 1) return exoPosts(wall, bay, exo);
	return [{ key: `${wall.edgeIndex}/0`, x: exoSpan(wall, exo)[0] }];
}

/** Rank in which repeated halving of `[0, 1)` reaches a position (van der Corput order). */
function halvingRank(position: number): number {
	let [bits, rank] = [Math.round(position * HALVINGS) % HALVINGS, 0];
	for (let step = HALVINGS / 2; bits > 0; step /= 2) {
		rank += (bits % 2) * step;
		bits = Math.floor(bits / 2);
	}
	return rank / HALVINGS;
}
