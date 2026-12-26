/** Plans the floor-aligned courses of a tapered or curved Brutalist tier. */

import { ringMeanRadius } from '../../../envelope/ring-mitre.ts';
import { sampleProfileRing, tierProfile } from '../../../envelope/volume-profile.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';

/** Simplification of one profile build; every coarser step doubles the spacing. */
export interface ProfileDetail {
	/** Relief of the cells: 0 framed reveals, 1 splayed reveals, 2 flat distant cells. */
	readonly lod: 0 | 1 | 2;
	readonly coarse: number;
}

/** One course line; `glazed` and `plinth` describe the band that rises from it. */
export interface ProfileRow {
	/** World elevation in meters. */
	readonly y: number;
	/** Setback of the whole course in meters. */
	readonly inset: number;
	/** Whether the bay relief is developed at this line; the ends of the tier stay plain. */
	readonly relief: boolean;
	readonly glazed: boolean;
	readonly plinth: boolean;
	/** Storey line counted from the datum, which alternates mirrored relief. */
	readonly level: number;
}

const MIN_BAND = 0.8;
const SLAB = 0.32;
const LEDGE = 0.07;
const MAX_SPLITS = 3;
/** Greatest distance in meters between a curved section and its chord. */
const CHORD_ERROR = 0.28;

/** Returns ascending courses from the foot to the top, refined where the section curves. */
export function profileRows(
	tier: BrutalistTier,
	design: TierDesign,
	detail: ProfileDetail
): ProfileRow[] {
	const { bottomY, topY, profile } = tier.volume;
	const curved = (profile?.length ?? 0) > 2;
	const plain = { inset: 0, relief: false, glazed: false, plinth: false, level: 0 };
	const inner =
		detail.lod === 2 ? levelRows(tier, detail, curved) : bandRows(tier, design, detail.coarse);
	const foot = { ...plain, y: bottomY, plinth: inner[0]?.plinth ?? false };
	const rows = [foot, ...inner, { ...plain, y: topY }];
	return curved ? refine(tier, rows, CHORD_ERROR * detail.coarse) : rows;
}

function levelRows(tier: BrutalistTier, { coarse }: ProfileDetail, curved: boolean): ProfileRow[] {
	if (!curved) return [];
	const { datum, floorHeight, volume } = tier;
	const rows: ProfileRow[] = [];
	const pitch = floorHeight * coarse;
	for (let level = Math.floor((volume.bottomY - datum) / pitch) + 1; ; level++) {
		const y = datum + level * pitch;
		if (y >= volume.topY - LEDGE) return rows;
		if (y <= volume.bottomY + LEDGE) continue;
		rows.push({ y, inset: 0, relief: false, glazed: false, plinth: false, level });
	}
}

function bandRows(tier: BrutalistTier, design: TierDesign, coarse: number): ProfileRow[] {
	const { datum, floorHeight, volume } = tier;
	const first = Math.floor((volume.bottomY - datum) / floorHeight + 1e-6);
	const last = Math.ceil((volume.topY - datum) / floorHeight - 1e-6);
	const slab = Math.min(SLAB, floorHeight * 0.1);
	const recess = design.system === 'overhang' ? Math.min(0.62, design.depth * 0.46) : 0;
	const rows: ProfileRow[] = [];
	for (let level = first; level < last; level += coarse) {
		const low = Math.max(volume.bottomY, datum + level * floorHeight) + slab;
		const high = Math.min(volume.topY, datum + (level + 1) * floorHeight) - slab;
		if (high - low < Math.min(MIN_BAND, floorHeight * 0.4)) continue;
		const plinth = level === first && design.base !== 'flush';
		const glazed = !(plinth && design.base === 'battered');
		const sill = { y: low, inset: recess, relief: true, glazed, plinth, level };
		const head = { ...sill, y: high, glazed: false, plinth: false, level: level + 1 };
		if (recess === 0) rows.push(sill, head);
		else
			rows.push(
				{ ...sill, inset: 0, glazed: false },
				{ ...sill, y: low + LEDGE },
				{ ...head, y: high - LEDGE },
				{ ...head, inset: 0 }
			);
	}
	return rows;
}

function refine(tier: BrutalistTier, rows: readonly ProfileRow[], tolerance: number): ProfileRow[] {
	const stations = tierProfile(tier.volume);
	const radius = (y: number) => ringMeanRadius(sampleProfileRing(stations, y));
	const split = (low: ProfileRow, high: ProfileRow, depth: number): ProfileRow[] => {
		const y = (low.y + high.y) / 2;
		const error = Math.abs(radius(y) - (radius(low.y) + radius(high.y)) / 2);
		if (depth === 0 || error < tolerance) return [low];
		const middle = { ...low, y, inset: (low.inset + high.inset) / 2 };
		return [...split(low, middle, depth - 1), ...split(middle, high, depth - 1)];
	};
	const last = rows[rows.length - 1];
	return [...rows.slice(1).flatMap((row, i) => split(rows[i], row, MAX_SPLITS)), last];
}
