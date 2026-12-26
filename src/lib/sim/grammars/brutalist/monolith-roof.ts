/** Builds the parapet profile and connects service cores to annotated openings in the roof deck. */

import { type WallFrame, wallPoint } from './brutalist-frame.ts';
import { ARRIS, patch, ROOF, UP, WALL } from './brutalist-patch.ts';
import type { BrutalistWriter, SurfacePoint } from './brutalist-writer.ts';
import { belt, type Course, type MonolithSite, outline, perimeter } from './monolith-walls.ts';

type Footprint = readonly [left: number, right: number, near: number, far: number];

const CAP = 0.08;

/** Closes the crown with a recessed deck, chamfered coping and attached roof cores. */
export function monolithRoof(site: MonolithSite, cores: number): void {
	const { height, crown } = site.plan;
	const scale = Math.min(1, (height - crown) / 1.2);
	const deck = height - 0.87 * scale;
	const courses: Course[] = [{ y: crown, inset: 0 }];
	if (site.lod === 0)
		courses.push(
			{ y: crown + 0.025 * scale, inset: 0.055, style: ARRIS },
			{ y: crown + 0.115 * scale, inset: 0.055, style: ARRIS },
			{ y: crown + 0.14 * scale, inset: 0 }
		);
	courses.push(
		{ y: height - CAP * scale, inset: 0 },
		{ y: height, inset: CAP, style: ARRIS },
		{ y: height, inset: 0.46, inner: true, style: ARRIS },
		{ y: height - CAP * scale, inset: 0.54, inner: true, style: ARRIS },
		{ y: deck, inset: 0.54, inner: true }
	);
	for (let i = 1; i < courses.length; i++) belt(site, courses[i - 1], courses[i]);
	const last = courses[courses.length - 1];
	roofDeck(site.streams.opaque, site.frames[0], outline(perimeter(site, last)), {
		y: last.y,
		margin: last.inset * site.footprintScale * 1.3,
		heights: [3.75, 2.45].slice(0, cores)
	});
}

/** Closes a horizontal deck with sealed windowless cores in the first wall's clear span. */
export function roofDeck(
	opaque: BrutalistWriter,
	frame: WallFrame,
	rim: readonly SurfacePoint[],
	{ y, margin, heights }: { y: number; margin: number; heights: readonly number[] }
): void {
	const span = frame.width - 2 * margin;
	const depth = frame.clearance - 2 * margin;
	const footprints: Footprint[] = [
		[margin + span * 0.15, margin + span * 0.51, margin + depth * 0.15, margin + depth * 0.48],
		[margin + span * 0.66, margin + span * 0.85, margin + depth * 0.61, margin + depth * 0.84]
	];
	const bases = footprints.slice(0, heights.length).map((bounds) => planRing(frame, bounds, y));
	patch(opaque, rim, bases, UP, ROOF);
	for (const [i, base] of bases.entries()) core(opaque, frame, footprints[i], base, y + heights[i]);
}

function core(
	opaque: BrutalistWriter,
	frame: WallFrame,
	bounds: Footprint,
	base: SurfacePoint[],
	y: number
): void {
	const bevel = Math.min(CAP, (frame.origin.y + y - base[0].point.y) * 0.5);
	const upper = planRing(frame, bounds, y - bevel);
	const [left, right, near, far] = bounds;
	const inset = Math.min(CAP, (right - left) / 4, (far - near) / 4);
	const cap = planRing(frame, [left + inset, right - inset, near + inset, far - inset], y);
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		opaque.strip([base[i], base[j], upper[j], upper[i]], WALL);
		opaque.strip([upper[i], upper[j], cap[j], cap[i]], ARRIS);
	}
	opaque.strip(cap, ROOF);
}

function planRing(
	frame: WallFrame,
	[left, right, near, far]: Footprint,
	y: number
): SurfacePoint[] {
	return [
		wallPoint(frame, left, y, near),
		wallPoint(frame, right, y, near),
		wallPoint(frame, right, y, far),
		wallPoint(frame, left, y, far)
	];
}
