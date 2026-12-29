/** Solves people and load together: circulation, hung rooms, posts, open crown and braces. */

import type { TubeTier } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { toTier } from '../core/wall-frame.ts';
import { roofDepth } from '../core/wall-rays.ts';
import type { TubeColor } from '../tube-surfaces.ts';
import { type Brace, braceColor, planBraces } from './frame-braces.ts';
import { columnLimit, type LoadedPost, loadPosts, type Post, planPosts } from './frame-posts.ts';
import { ramp } from './part-ranks.ts';
import { hungLoads, type ProjectingRoom, planProjectingRooms } from './projecting-rooms.ts';
import type { SpaceProgram } from './space-program.ts';
import type { SpaceClaim, SpaceReservations } from './space-reservations.ts';
import { planTransit, type TransitPlan } from './transit-plan.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Load-bearing steel with the circulation and rooms that it has to clear or carry. */
export interface FramePlan {
	readonly transit: readonly TransitPlan[];
	readonly pods: readonly ProjectingRoom[];
	readonly posts: readonly LoadedPost[];
	/** Largest radius of a column in meters, `0` without a frame. */
	readonly columnRadius: number;
	/** Height of the open steel crown above the roof in meters, `0` without one. */
	readonly crownRise: number;
	readonly braces: readonly Brace[];
	/** Colors of the braces; services pick contrasting ones. */
	readonly accents: ReadonlySet<TubeColor>;
}

/** Group of all steel; posts, braces and stays meet on purpose. */
export const FRAME_GROUP = 'frame';
/** Crown height above the roof for bay and for mega bracing at full strength, in meters. */
const CROWN_RISE = [2.6, 6.5] as const;
const MIN_CROWN = 0.6;

/** Plans the frame around its circulation and rooms and claims all of them. */
export function planFrame(
	tier: TubeTier,
	axes: TubeAxes,
	program: SpaceProgram,
	reservations: SpaceReservations
): FramePlan {
	const stands = planPosts(tier, axes);
	// Posts hold their place at full size until the loads of all rooms are known.
	for (const post of stands) reservations.claim(postClaim(tier, post, columnLimit(tier)));
	const transit = planTransit(tier, axes, reservations);
	const pods = planProjectingRooms(tier, axes, program.clusters, reservations);
	const posts = loadPosts(tier, axes, stands, hungLoads(pods));
	reservations.release(FRAME_GROUP);
	for (const post of posts) reservations.claim(postClaim(tier, post, post.radii[0]));
	const braces = planBraces(tier, axes, posts, program).filter((brace) =>
		reservations.claim(braceClaim(tier, brace))
	);
	return {
		transit,
		pods,
		posts,
		columnRadius: Math.max(0, ...posts.map(({ radii }) => radii[0])),
		crownRise: posts.length > 0 ? crownHeight(tier, axes) : 0,
		braces,
		accents: new Set(braces.map(({ storeys }) => braceColor(storeys)))
	};
}

/** Height of the open lattice above the roof; low crowns and covered tiers have none. */
function crownHeight(tier: TubeTier, { crown, frame, braceReach }: TubeAxes): number {
	const { roof, isCovered } = tier;
	const depths = roof ? roof.walls.map((wall) => roofDepth(roof, wall, wall.width / 2)) : [];
	const full = crown * ramp(frame, 0.1, 0.8) * mix(...CROWN_RISE, braceReach);
	const rise = Math.min(full, Math.min(...depths) / 2);
	return isCovered || rise < MIN_CROWN ? 0 : rise;
}

function postClaim({ exo, height }: TubeTier, { wall, x }: Post, radius: number): SpaceClaim {
	const [from, to] = [toTier(wall, [x, 0, exo]), toTier(wall, [x, height, exo])];
	return { group: FRAME_GROUP, capsules: [{ from, to, radius }] };
}

function braceClaim({ exo }: TubeTier, { wall, x0, x1, y0, y1, radius }: Brace): SpaceClaim {
	const diagonal = (from: number, to: number) => {
		return { from: toTier(wall, [from, y0, exo]), to: toTier(wall, [to, y1, exo]), radius };
	};
	return { group: FRAME_GROUP, capsules: [diagonal(x0, x1), diagonal(x1, x0)] };
}
