/** Builds the parapet profile and connects service cores to annotated openings in the roof deck. */

import { ARRIS } from '../core/brutalist-patch.ts';
import type { TierDesign } from '../core/brutalist-tier.ts';
import { outline } from '../core/brutalist-writer.ts';
import { CAP, roofDeck } from '../core/roof-deck.ts';
import { belt, type Course, type MonolithSite, perimeter } from './monolith-walls.ts';

/** Closes the crown with a coping, recessed deck and roof cores, or level below another tier. */
export function monolithRoof(site: MonolithSite, { cores, covered }: TierDesign): void {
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
	courses.push({ y: height - CAP * scale, inset: 0 }, { y: height, inset: CAP, style: ARRIS });
	const parapet: Course[] = [
		{ y: height, inset: 0.46, inner: true, style: ARRIS },
		{ y: height - CAP * scale, inset: 0.54, inner: true, style: ARRIS },
		{ y: deck, inset: 0.54, inner: true }
	];
	if (!covered) courses.push(...parapet);
	for (let i = 1; i < courses.length; i++) belt(site, courses[i - 1], courses[i]);
	const last = courses[courses.length - 1];
	roofDeck(site.streams.opaque, site.frames[0], outline(perimeter(site, last)), {
		y: last.y,
		margin: last.inset * site.footprintScale * 1.3,
		heights: [3.75, 2.45].slice(0, cores)
	});
}
