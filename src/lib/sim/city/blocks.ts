/** Fits dry block footprints and reserves separated civic squares on the original street plan. */

import { area, center, distance, type Point, type Ring } from '../grid/planar-geometry.ts';
import type { Design, PathPlan } from '../paths/path-plan.ts';
import { reservations } from '../paths/reservations.ts';
import type { Space } from '../space/space.ts';
import { freezeSet } from '../value-validation.ts';
import { inset } from './block-inset.ts';
import { surveyBlock } from './block-survey.ts';

/** Use and buildable polygons of one active Grid address. */
export interface CityBlock {
	/** Cell index and stable Grid key. */
	readonly cell: number;
	readonly key: string;
	/** Superblock representative cell index. */
	readonly group: number;
	/** A paved remnant cannot fit the minimum buildable width. */
	readonly role: 'built' | 'open' | 'paved' | 'plaza';
	/** Source ring and convex dry pieces in world XZ meters. */
	readonly ring: Ring;
	readonly pieces: readonly Ring[];
	/** Lowest and highest ground in meters under the pieces, zero for vacant sites. */
	readonly low: number;
	readonly high: number;
	/** Sampled upper roof limit in world Y meters when Space is present. */
	readonly roofLimit?: number;
}

const square = {
	minimum: 300,
	maximum: 1100,
	footprint: 120,
	gap: 60,
	activity: 0.35,
	bankBonus: 0.1
};
const vacantSite = { pieces: Object.freeze([]), low: 0, high: 0 };

/** Derives a single address independently, including local width replacements. */
export function blockAt(base: Design, plan: PathPlan, cell: number, space?: Space): CityBlock {
	const { mesh, rings, surface } = base.routes.source;
	const ring = rings[cell];
	const site = { cell, key: mesh.cellKeys[cell], group: plan.groups[cell], ring };
	const open: CityBlock = Object.freeze({ ...site, role: 'open', ...vacantSite });
	if (!plan.fronts[cell].length) return open;
	const pieces = inset(ring, reservations(base, plan, cell), base.inputs.minWidth);
	if (!pieces.length) return Object.freeze({ ...open, role: 'paved' });
	const survey = surveyBlock(surface, pieces, space);
	if (!survey) return open;
	return Object.freeze({ ...site, role: 'built', pieces, ...survey });
}

/** Removes the building while retaining its cell, land boundary and group. */
export function vacant({ cell, key, group, ring }: CityBlock, role: 'plaza' | 'open'): CityBlock {
	return Object.freeze({ cell, key, group, ring, role, ...vacantSite });
}

/** Keeps up to two active, well-separated squares, with at most one on the waterfront. */
export function civicSquares(plan: PathPlan, blocks: CityBlock[]): ReadonlySet<number> {
	const candidates = blocks.flatMap((block) => squareSite(plan, blocks, block));
	candidates.sort((left, right) => right.score - left.score);
	const chosen = new Set<number>();
	let first: Point | undefined;
	let hasBank = false;
	for (const { bank, point, cell } of candidates) {
		if (first && ((bank && hasBank) || distance(point, first) < square.gap)) continue;
		first ??= point;
		hasBank ||= bank;
		chosen.add(cell);
		blocks[cell] = vacant(blocks[cell], 'plaza');
		if (chosen.size === 2) break;
	}
	return freezeSet(chosen);
}

function squareSite(plan: PathPlan, blocks: CityBlock[], { cell, pieces, ring }: CityBlock) {
	const footprint = pieces.reduce((sum, piece) => sum + area(piece), 0);
	const size = area(ring);
	if (footprint < square.footprint || size < square.minimum || size > square.maximum) return [];
	const streets = plan.fronts[cell];
	const bank = streets.some((edge) => edge.rank === 'quay');
	const enclosed = streets.every(
		(edge) => blocks[edge.cell === cell ? edge.other : edge.cell]?.role === 'built'
	);
	if (!bank && !enclosed) return [];
	const volume = streets.reduce((sum, edge) => sum + edge.flow * edge.length, 0);
	const perimeter = streets.reduce((sum, edge) => sum + edge.length, 0);
	const score = volume / perimeter + (bank ? square.bankBonus : 0);
	return score >= square.activity ? [{ bank, cell, score, point: center(ring) }] : [];
}
