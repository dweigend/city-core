/** Emits the Monolith's ground courses, perforated walls and canonical perimeter stations. */

import { type FacadeLod, MaterialRole } from '../facade/facade-types.ts';
import { type WallFrame, wallPoint } from './brutalist-frame.ts';
import { ARRIS, DOWN, PLINTH, patch, WALL } from './brutalist-patch.ts';
import { type Mitre, mitre } from './brutalist-ring.ts';
import { hasRecessedFoot, type TierDesign } from './brutalist-tier.ts';
import type { BrutalistStreams, SurfacePoint, SurfaceStyle } from './brutalist-writer.ts';
import type { MonolithPlan, Opening } from './monolith-layout.ts';
import { CHAMFER, expand, rectangle, reveal, wallSeat } from './monolith-reveal.ts';

const GROOVE = { role: MaterialRole.accent } as const;
const CORNER_ARRIS = 0.08;
/** Cosine above which a faceted corner reads as a curve and keeps its plain edge. */
const SMOOTH_COS = 0.94;

/** Ground storey, the same storey of a tier above a setback, or the storeys over it. */
type Band = 'ground' | 'raised' | 'body';

/** A closed course profile in wall-local meters. Inner surfaces offset party walls as well. */
export interface Course {
	readonly y: number;
	readonly inset: number;
	readonly inner?: boolean;
	readonly style?: SurfaceStyle;
}

/** One shared ring, opening plan and LOD for the wall and roof assembly. */
export interface MonolithSite {
	readonly streams: BrutalistStreams;
	readonly frames: readonly WallFrame[];
	readonly plan: MonolithPlan;
	readonly lod: FacadeLod;
	/** Scale for horizontal course offsets where the parcel cannot fit full-size concrete profiles. */
	readonly footprintScale: number;
}

/** Builds the routed perimeter faces and closes the underside. */
export function monolithWalls(site: MonolithSite, base: TierDesign['base']): void {
	const { streams, plan } = site;
	const battered = base === 'battered';
	const foot = { y: 0, inset: hasRecessedFoot(base) ? 0.08 : 0 };
	const heel = Math.min(0.08, plan.shoulder * 0.5);
	if (battered) batter(site, foot);
	else {
		belt(site, foot, { y: heel, inset: 0, style: ARRIS });
		wallBand(site, heel, plan.shoulder, base === 'flush' ? 'raised' : 'ground');
		belt(site, { y: plan.shoulder, inset: 0 }, { y: plan.transfer, inset: 0 });
	}
	wallBand(site, plan.transfer, plan.crown, 'body');
	patch(streams.opaque, outline(perimeter(site, foot)), [], DOWN, PLINTH);
}

/** Emits a ring of wall and corner spans between two courses. */
export function belt(site: MonolithSite, from: Course, to: Course): void {
	const lower = perimeter(site, from);
	const upper = perimeter(site, to);
	for (const [i, start] of lower.entries()) {
		const j = (i + 1) % lower.length;
		const frame = site.frames[Math.floor(i / 2)];
		const style = i % 2 !== 0 ? ARRIS : (to.style ?? WALL);
		site.streams.opaque.strip(
			[start, lower[j], upper[j], upper[i]],
			frame.party && !to.inner ? WALL : style
		);
	}
}

/** Computes two matching course endpoints per wall, in positive outward-face winding. */
export function perimeter(site: MonolithSite, course: Course): SurfacePoint[] {
	return site.frames.flatMap((frame, i) => {
		const [start, end] = wallEnds(site, i, course);
		return [
			wallPoint(frame, start.back, course.y, start.depth),
			wallPoint(frame, frame.width - end.back, course.y, end.depth)
		];
	});
}

/** Removes coincident mitre stations before planar triangulation of a cap. */
export function outline(points: readonly SurfacePoint[]): SurfacePoint[] {
	return points.filter(
		({ point }, i) => point.distanceToSquared(points[(i + 1) % points.length].point) > 1e-16
	);
}

function wallEnds(
	{ frames, plan, footprintScale }: MonolithSite,
	i: number,
	course: Course
): [Mitre, Mitre] {
	const last = (i + frames.length - 1) % frames.length;
	const next = (i + 1) % frames.length;
	const frame = frames[i];
	const prev = frames[last];
	const inset = ({ party }: WallFrame) =>
		party && !course.inner ? 0 : course.inset * footprintScale;
	const start = mitre(frame.start, inset(frame), inset(prev));
	const end = mitre(frame.end, inset(frame), inset(frames[next]));
	const left = bevel(prev, frame, last === plan.corner?.index) * footprintScale;
	const right = bevel(frame, frames[next], i === plan.corner?.index) * footprintScale;
	return [
		{ ...start, back: start.back + left },
		{ ...end, back: end.back + right }
	];
}

function bevel(frame: WallFrame, next: WallFrame, cut: boolean): number {
	const sharp = frame.end.sin > 0 && frame.end.cos < SMOOTH_COS;
	return sharp && !cut && !frame.party && !next.party ? CORNER_ARRIS : 0;
}

function batter(site: MonolithSite, foot: Course): void {
	const { shoulder, transfer } = site.plan;
	const span = Math.min(1, (transfer - shoulder) / 0.4);
	const courses: Course[] = [
		foot,
		{ y: shoulder, inset: 0.43, style: PLINTH },
		{ y: shoulder + 0.065 * span, inset: 0.32, style: ARRIS },
		{ y: shoulder + 0.245 * span, inset: 0.32, style: GROOVE },
		{ y: shoulder + 0.305 * span, inset: 0, style: ARRIS },
		{ y: transfer, inset: 0 }
	];
	const profile = site.lod === 2 ? [courses[0], courses[1], courses[4], courses[5]] : courses;
	for (let i = 1; i < profile.length; i++) belt(site, profile[i - 1], profile[i]);
}

function wallBand(site: MonolithSite, low: number, high: number, band: Band): void {
	const { frames, streams, plan, lod } = site;
	const body = band === 'body';
	const lower = perimeter(site, { y: low, inset: 0 });
	const upper = perimeter(site, { y: high, inset: 0 });
	for (const [i, frame] of frames.entries()) {
		const left = i * 2;
		const right = left + 1;
		const next = (right + 1) % lower.length;
		const wall = plan.walls[i];
		const start = body && i === plan.corner?.index ? plan.corner.first : undefined;
		const end =
			body && plan.corner && i === (plan.corner.index + 1) % frames.length
				? plan.corner.second
				: undefined;
		const contour = [
			lower[left],
			lower[right],
			...notch(frame, start, true),
			upper[right],
			upper[left],
			...notch(frame, end, false)
		];
		const openings = body ? wall.body : wall.ground;
		const holes = openings.map((opening) => rectangle(frame, expand(opening, CHAMFER)));
		const style = bandStyle(site, i, band);
		patch(streams.opaque, contour, holes, frame.normal, style);
		const seat = wallSeat(frame, wall, streams, plan, lod);
		for (const [j, opening] of openings.entries()) reveal(seat, opening, holes[j]);
		if (!start) streams.opaque.strip([lower[right], lower[next], upper[next], upper[right]], ARRIS);
	}
}

function bandStyle({ lod, frames, plan }: MonolithSite, i: number, band: Band): SurfaceStyle {
	if (frames[i].party) return WALL;
	if (band === 'ground') return PLINTH;
	if (lod !== 2) return WALL;
	const width = frames[i].width;
	return { ...WALL, pitch: width / plan.walls[i].bays, key: width };
}

function notch(frame: WallFrame, cut: Opening | undefined, atEnd: boolean): SurfacePoint[] {
	if (!cut) return [];
	const mouth = expand(cut, CHAMFER);
	const outside = atEnd ? frame.width : 0;
	const inside = atEnd ? mouth.left : mouth.right;
	const points = [
		wallPoint(frame, outside, mouth.low),
		wallPoint(frame, inside, mouth.low),
		wallPoint(frame, inside, mouth.high),
		wallPoint(frame, outside, mouth.high)
	];
	return atEnd ? points : points.reverse();
}
