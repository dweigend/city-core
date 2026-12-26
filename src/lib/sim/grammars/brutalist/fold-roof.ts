/** Closes the ground and crown of folded and level concrete shells. */

import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { type FoldBounds, roundedPartyPlanes } from './brutalist-frame.ts';
import { ARRIS, DOWN, PLINTH, patch, WALL } from './brutalist-patch.ts';
import { ringClearance } from './brutalist-ring.ts';
import { type BrutalistTier, hasRecessedFoot, type TierDesign } from './brutalist-tier.ts';
import {
	brutalistStreams,
	finishBrutalist,
	type SurfacePoint,
	type SurfaceStyle
} from './brutalist-writer.ts';
import { type DrumFrame, drumCaps } from './drum-shell.ts';
import {
	type FoldCourse,
	type FoldRing,
	type FoldSite,
	type FoldWall,
	foldBand,
	foldRing
} from './fold-wall.ts';
import { roofDeck } from './monolith-roof.ts';
import { outline } from './monolith-walls.ts';

/** Shares the wall charts, foundation datum and mesh reservations of a folded shell. */
export function foldSite(
	tier: BrutalistTier,
	walls: readonly FoldWall[],
	opaque: number,
	glass: number
): FoldSite {
	const { floorHeight: floor, datum, volume } = tier;
	const frames = walls.map(({ frame }) => frame);
	const streams = brutalistStreams(tier, opaque, glass, roundedPartyPlanes(frames));
	const scale = Math.min(1, ringClearance(frames) / 4);
	return { walls, streams, floor, datum: datum - volume.bottomY, scale };
}

/** Finishes a folded shell with its wall and storey counts. */
export function finishFold(
	site: FoldSite,
	bounds: FoldBounds,
	bays: number,
	openings: number
): FacadeMesh {
	const walls = site.walls.filter(({ frame }) => !frame.party).length;
	const floors = walls * Math.floor(bounds.height / bounds.floor);
	return finishBrutalist(site.streams, { walls, bays, openings, floors });
}

/** Crown sample and the cast finish on the course feeding into it. */
export interface CrownCourse extends FoldCourse {
	readonly style?: SurfaceStyle;
}

/** Closes the outer crown, coping, inner shell and flat deck in a single manifold. */
export function foldRoof(
	site: FoldSite,
	body: FoldRing,
	courses: readonly CrownCourse[],
	heights: readonly number[]
): void {
	let rim = body;
	for (const course of courses) {
		const next = foldRing(site, course);
		foldBand(site, [rim, next], course.style ?? WALL);
		rim = next;
	}
	const deck = courses[courses.length - 1];
	roofDeck(site.streams.opaque, site.walls[0].frame, outline(rim.flat()), {
		y: deck.y,
		margin: (deck.inset ?? 0) * site.scale * 1.25,
		heights
	});
}

/** Adds the rim, rear face and flat bottom of a hollow crown. */
export function hollowCrown(
	cap: CrownCourse,
	deck: number,
	inset: number,
	chamfer: number
): CrownCourse[] {
	return [
		{ y: cap.y, rise: cap.rise, inset: inset - chamfer, inner: true, style: ARRIS },
		{ y: cap.y - chamfer, rise: cap.rise, inset, inner: true, style: ARRIS },
		{ y: deck, inset, inner: true }
	];
}

/** Closes a level curtain or stepped trays with a flat lip and, unless covered, a parapet. */
export function levelCrown(
	site: FoldSite,
	body: FoldRing,
	{ head, height }: FoldBounds,
	inset: number,
	heights: readonly number[],
	covered: boolean
): void {
	const bevel = Math.min(0.075, (height - head) * 0.07);
	const cap = { y: height, inset: inset + bevel, style: ARRIS };
	const deck = height - (height - head) * 0.46;
	const inner = covered ? [] : hollowCrown(cap, deck, inset + 0.51, bevel);
	foldRoof(site, body, [{ y: height - bevel, inset }, cap, ...inner], heights);
}

/** Builds a grounded, optionally glazed plinth up to the curtain's sill ring. */
export function curtainPlinth(
	site: FoldSite,
	{ base }: FoldBounds,
	style: TierDesign['base'],
	lod: FacadeLod
): readonly [FoldRing, number] {
	const ground = foldRing(site, {
		y: 0,
		inset: hasRecessedFoot(style) ? 0.08 : 0
	});
	const foot = foldRing(site, { y: base * 0.23, inset: style === 'battered' ? 0.22 : 0 });
	const top = foldRing(site, { y: base });
	const apertures = style === 'arcade' ? 'arcade' : 'windows';
	const solid = style === 'battered' || lod === 2 || site.walls[0].frame.circle;
	const finish = style === 'flush' ? WALL : PLINTH;
	foldBand(site, [ground, foot], finish);
	return [ground, foldBand(site, [foot, top], finish, solid ? undefined : apertures)];
}

/** Caps the level curtain around its grounded ring and parapet. */
export function closeCurtain(
	site: FoldSite,
	bounds: FoldBounds,
	ground: FoldRing,
	top: FoldRing,
	{ cores, covered }: TierDesign,
	drum?: DrumFrame
): void {
	if (drum) drumCaps(site.streams.opaque, drum, bounds, ground[0], top[0], 0, { cores, covered });
	else {
		patch(site.streams.opaque, outline(ground.flat()), [], DOWN, PLINTH);
		levelCrown(site, top, bounds, 0, [4.65, 3.4].slice(0, cores), covered);
	}
}

/** Largest height in meters of the soffit that closes the recesses below the crown. */
const SOFFIT_RISE = 0.3;

/** Returns every recess of a relief to the wall plane, below the crown. */
export function soffitRing(site: FoldSite, body: FoldRing, { head, height }: FoldBounds): FoldRing {
	const y = head + Math.min(SOFFIT_RISE, (height - head) * 0.25);
	const rim = foldRing(site, { y });
	foldBand(site, [body, rim]);
	return rim;
}

/** Closes a relief on straight walls with its soffit, a level crown and the roof cores. */
export function soffitCrown(
	site: FoldSite,
	body: FoldRing,
	bounds: FoldBounds,
	{ cores, covered }: TierDesign
): void {
	const heights = [4.1, 3.2].slice(0, cores).map((rise) => Math.min(rise, bounds.height * 0.5));
	levelCrown(site, soffitRing(site, body, bounds), bounds, 0, heights, covered);
}

/** Closes the ground, soffit and crown of a relief around a drum. */
export function soffitDrum(
	site: FoldSite,
	bounds: FoldBounds,
	[ground]: FoldRing,
	body: FoldRing,
	design: TierDesign,
	drum: DrumFrame
): void {
	const [rim] = soffitRing(site, body, bounds);
	// Fins stand on paired stations, which meet on the circle.
	const single = (row: readonly SurfacePoint[]) =>
		row.filter(({ point }, i) => i === 0 || !point.equals(row[i - 1].point));
	drumCaps(site.streams.opaque, drum, bounds, single(ground), single(rim), 0, design);
}

/** Scales the center crease for a distant perforated curtain silhouette. */
export function distantCurtain(
	site: FoldSite,
	bounds: FoldBounds,
	range: number,
	top: FoldRing
): void {
	const { base, head } = bounds;
	const depth = ({ fold }: { fold: number }, { frame }: FoldWall) =>
		fold * Math.min(range * 0.36, frame.clearance * 0.1);
	const middle = foldRing(site, { y: (base + head) * 0.5, relief: depth });
	foldBand(site, [foldRing(site, { y: base }), middle, top], WALL, 'distant');
}
