/** Closes the ground and crown of folded and level concrete shells. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { type FoldBounds, roundedPartyPlanes } from './brutalist-frame.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { ARRIS, DOWN, PLINTH, patch, WALL } from './brutalist-patch.ts';
import { brutalistStreams, finishBrutalist, type SurfaceStyle } from './brutalist-writer.ts';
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
	envelope: Envelope,
	walls: readonly FoldWall[],
	opaque: number,
	glass: number
): FoldSite {
	const { floorHeight: floor, datum, volume } = envelope;
	const frames = walls.map(({ frame }) => frame);
	const clearance = Math.min(...frames.map(({ width, clearance }) => Math.min(width, clearance)));
	const streams = brutalistStreams(envelope, opaque, glass, roundedPartyPlanes(frames));
	const scale = Math.min(1, clearance / 4);
	return { walls, streams, floor, datum: datum - volume.bottomY, scale };
}

/** Finishes a folded shell and checks its combined stream budget. */
export function finishFold(
	site: FoldSite,
	bounds: FoldBounds,
	lod: FacadeLod,
	bays: number,
	openings: number
): FacadeMesh {
	const walls = site.walls.filter(({ frame }) => !frame.party).length;
	const floors = walls * Math.floor(bounds.height / bounds.floor);
	return finishBrutalist(site.streams, { walls, bays, openings, floors }, lod);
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

/** Closes a flat-lipped crown at the top of a level curtain or stepped set of trays. */
export function levelCrown(
	site: FoldSite,
	body: FoldRing,
	{ head, height }: FoldBounds,
	inset: number,
	heights: readonly number[]
): void {
	const bevel = Math.min(0.075, (height - head) * 0.07);
	const cap = { y: height, inset: inset + bevel, style: ARRIS };
	const deck = height - (height - head) * 0.46;
	const inner = hollowCrown(cap, deck, inset + 0.51, bevel);
	foldRoof(site, body, [{ y: height - bevel, inset }, cap, ...inner], heights);
}

/** Builds a grounded, optionally glazed plinth up to the curtain's sill ring. */
export function curtainPlinth(
	site: FoldSite,
	{ base }: FoldBounds,
	style: BrutalistParams['base'],
	lod: FacadeLod
): readonly [FoldRing, number] {
	const ground = foldRing(site, { y: 0, inset: style === 'battered' ? 0 : 0.08 });
	const foot = foldRing(site, { y: base * 0.23, inset: style === 'battered' ? 0.22 : 0 });
	const top = foldRing(site, { y: base });
	const apertures = style === 'arcade' ? 'arcade' : 'windows';
	const solid = style === 'battered' || lod === 2 || site.walls[0].frame.circle;
	foldBand(site, [ground, foot], PLINTH);
	return [ground, foldBand(site, [foot, top], PLINTH, solid ? undefined : apertures)];
}

/** Caps the level curtain around its grounded ring and parapet. */
export function closeCurtain(
	site: FoldSite,
	bounds: FoldBounds,
	ground: FoldRing,
	top: FoldRing,
	cores: number,
	drum?: DrumFrame
): void {
	if (drum) drumCaps(site.streams.opaque, drum, bounds, ground[0], top[0], 0, cores);
	else {
		patch(site.streams.opaque, outline(ground.flat()), [], DOWN, PLINTH);
		levelCrown(site, top, bounds, 0, [4.65, 3.4].slice(0, cores));
	}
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
