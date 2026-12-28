/** Macro zones of the brick wave: sculpted masonry against planter shelves or braced balconies. */

import type { FrameWall } from '../core/eco-frame.ts';
import type { BaySpan, StoreyBand } from '../core/eco-layout.ts';
import type { EcoTopology } from '../eco-params.ts';

/** Construction of a zone. */
export type ZoneKind = 'brick' | 'waffle' | 'cross';

/** Neighboring bays of one storey with the same construction. */
export interface ZoneRun {
	readonly kind: ZoneKind;
	readonly storey: StoreyBand;
	readonly bays: readonly BaySpan[];
	/** Ends in meters. Ends inside a wall stay just off the bay border, so that they are capped. */
	readonly x0: number;
	readonly x1: number;
}

/** Share of a wall that each flank takes. */
const FLANK = 0.24;
/** Bays per rhythm around a drum, half of them masonry. */
const DRUM_RHYTHM = 4;
/** Storeys per masonry block beside planter shelves. */
export const BLOCK_STOREYS = 2;
const END_GAP = 0.012;

/** Divides a storey into runs of equal construction, in ascending wall position. */
export function planZones(frame: FrameWall, topology: EcoTopology, storey: StoreyBand): ZoneRun[] {
	const groups: BaySpan[][] = [];
	let last: ZoneKind | undefined;
	for (const bay of [...frame.bays].sort((a, b) => a.x0 - b.x0)) {
		const kind = zoneAt(frame, topology, bay, storey);
		if (kind === last) groups[groups.length - 1].push(bay);
		else groups.push([bay]);
		last = kind;
	}
	return groups.map((bays) => {
		const kind = zoneAt(frame, topology, bays[0], storey);
		const [x0, x1] = [bays[0].x0, bays[bays.length - 1].x1];
		return { kind, storey, bays, x0: endAt(frame, x0, 1), x1: endAt(frame, x1, -1) };
	});
}

/**
 * Construction of one bay. The zones of a straight wall are symmetric and their flanks depend on the
 * storey alone, so both walls of a building corner always continue each other.
 */
function zoneAt(
	{ wall, borders }: FrameWall,
	topology: EcoTopology,
	{ index }: BaySpan,
	{ index: level }: StoreyBand
): ZoneKind {
	const other = topology === 'cross' ? 'cross' : 'waffle';
	const isUpper = other === 'waffle' && Math.floor(level / BLOCK_STOREYS) % 2 === 1;
	const count = borders.length - 1;
	const fromCorner = Math.min(index, count - 1 - index);
	const isFlank =
		wall.facets > 1
			? index % DRUM_RHYTHM < DRUM_RHYTHM / 2
			: fromCorner < Math.max(1, Math.round(count * FLANK));
	// Masonry fills the middle of a braced building and changes sides beside planter shelves.
	return isFlank === isUpper ? 'brick' : other;
}

/** Moves an end off the bay border, unless the run continues around a building corner. */
function endAt({ wall }: FrameWall, x: number, side: number): number {
	const isCorner = wall.facets === 1 && (x < END_GAP || x > wall.width - END_GAP);
	return isCorner ? x : x + side * END_GAP;
}
