/** Wraps a folded crown around a recessed roof and connects the service cores. */

import { ARRIS, WALL } from './brutalist-patch.ts';
import type { SurfaceStyle } from './brutalist-writer.ts';
import { type FoldCourse, type FoldRing, type FoldSite, foldBand, foldRing } from './fold-wall.ts';
import { roofDeck } from './monolith-roof.ts';
import { outline } from './monolith-walls.ts';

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
