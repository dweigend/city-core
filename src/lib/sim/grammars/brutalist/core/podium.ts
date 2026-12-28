/** Builds the grounded base storey that cell and step shells stand on. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { FacadeLod } from '../../facade/facade-types.ts';
import { aperturePane } from './aperture-pane.ts';
import { writeAperturePanel } from './aperture-panel.ts';
import { type ChartRect, type FoldBounds, setbackFrame } from './brutalist-frame.ts';
import { ARRIS, PLINTH, patch, WALL } from './brutalist-patch.ts';
import { voidSpan } from './brutalist-ring.ts';
import { hasRecessedFoot, type TierDesign } from './brutalist-tier.ts';
import { outline, type SurfaceStyle } from './brutalist-writer.ts';
import { facetPoint } from './drum-shell.ts';
import type { FoldRing, FoldSite } from './fold-site.ts';
import { foldRing } from './fold-wall.ts';

/** Largest depth of the ground storey glass in meters. */
const GLASS_DEPTH = 0.45;
/** Narrowest ground opening in meters. */
export const MIN_OPENING = 0.8;
/** Segments of an arched head per LOD. */
export const ARCH_STEPS = [10, 6, 0] as const;

/** Upper edge and setback of the base storey. */
interface PodiumSeat {
	/** Border shared with the shell above; a party wall may carry extra stations. */
	readonly top: FoldRing;
	/** Setback of the whole storey in meters. */
	readonly inset: number;
}

/** Joins foundation and top ring in the authored base style; returns the ground ring and openings. */
export function buildPodium(
	site: FoldSite,
	{ base: height }: FoldBounds,
	{ base }: Pick<TierDesign, 'base'>,
	lod: FacadeLod,
	{ top, inset }: PodiumSeat
): { readonly ground: FoldRing; readonly openings: number } {
	const at = (y: number, step: number) => foldRing(site, { y, inset: inset / site.scale + step });
	const finish = base === 'flush' ? WALL : PLINTH;
	const ground = at(0, hasRecessedFoot(base) ? 0.08 : 0);
	if (base === 'battered') {
		const shoulder = at(height * 0.74, 0.46);
		joinRings(site, ground, shoulder, finish);
		joinRings(site, shoulder, top, ARRIS);
		return { ground, openings: 0 };
	}
	if (lod === 2) {
		joinRings(site, ground, top, finish);
		return { ground, openings: 0 };
	}
	const heel = Math.min(0.3, height * 0.1);
	const foot = at(heel, 0);
	joinRings(site, ground, foot, finish);
	const field = { inset, low: heel + 0.1, high: height * (base === 'arcade' ? 0.9 : 0.8) };
	const holes = site.walls.map((_, i) => groundOpenings(site, i, field, base === 'arcade', lod));
	for (const i of holes.keys()) perforated(site, i, [foot, top], holes[i], inset, finish, lod);
	return { ground, openings: holes.flat().length };
}

/**
 * Joins two rings of straight walls. Party walls stay one plane, so their rings may differ in
 * stations; all other walls need equal ones.
 */
export function joinRings(
	{ walls, streams: { opaque } }: FoldSite,
	low: FoldRing,
	high: FoldRing,
	style: SurfaceStyle
): void {
	for (const [i, { frame }] of walls.entries()) {
		const start = low[i];
		const end = high[i];
		if (frame.party) {
			patch(opaque, outline([...start, ...end.toReversed()]), [], frame.normal, WALL);
			continue;
		}
		for (let j = 1; j < start.length; j++)
			opaque.ruled([start[j - 1], start[j], end[j], end[j - 1]], style);
	}
}

function perforated(
	site: FoldSite,
	index: number,
	[foot, top]: readonly [FoldRing, FoldRing],
	holes: readonly Vector2[][],
	inset: number,
	front: SurfaceStyle,
	lod: FacadeLod
): void {
	const { frame, glass, pitch } = site.walls[index];
	const depth = glassDepth(frame.clearance);
	const { floor, datum } = site;
	const grid = { depth, detail: lod, floor, datum, stride: 1, mullion: pitch / 2 };
	const panes = holes.map((hole) => aperturePane(hole, grid));
	const point = facetPoint(setbackFrame(frame, inset), 0, frame.width, 0);
	const outer = outline([...foot[index], ...top[index].toReversed()]);
	const finish = { depth, glass, front: frame.party ? WALL : front };
	writeAperturePanel(site.streams, outer, panes, point, finish, lod === 2);
}

function groundOpenings(
	{ walls }: FoldSite,
	index: number,
	{ inset, low, high }: { inset: number; low: number; high: number },
	arched: boolean,
	lod: FacadeLod
): Vector2[][] {
	const { frame, pitch } = walls[index];
	if (frame.party || high - low < MIN_OPENING) return [];
	const depth = inset + glassDepth(frame.clearance);
	const frames = walls.map((wall) => wall.frame);
	const [first, last] = voidSpan(frames, index, depth);
	const pier = Math.max(0.24, pitch * 0.12);
	return Array.from({ length: Math.round(frame.width / pitch) }, (_, i) => ({
		left: Math.max(first, i * pitch + pier),
		right: Math.min(last, (i + 1) * pitch - pier),
		low,
		high
	}))
		.filter(({ left, right }) => right - left >= MIN_OPENING)
		.map((rect) => archRing(rect, arched ? ARCH_STEPS[lod] : 0));
}

/** Depth of the ground storey glass in meters. */
export function glassDepth(clearance: number): number {
	return Math.min(GLASS_DEPTH, clearance * 0.1);
}

/** Rectangle with an elliptical head of `steps` segments, or a flat one without any. */
export function archRing({ left, right, low, high }: ChartRect, steps: number): Vector2[] {
	const sill = [new Vector2(left, low), new Vector2(right, low)];
	if (steps === 0) return [...sill, new Vector2(right, high), new Vector2(left, high)];
	const half = (right - left) / 2;
	const rise = Math.min(half, (high - low) * 0.45);
	const head = Array.from({ length: steps + 1 }, (_, i) => {
		const angle = (Math.PI * i) / steps;
		return new Vector2(left + half * (1 + Math.cos(angle)), high - rise * (1 - Math.sin(angle)));
	});
	return [...sill, ...head];
}
