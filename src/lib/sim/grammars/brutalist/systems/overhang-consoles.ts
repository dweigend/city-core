/** Carries the slab edges of an Overhang on consoles that grow out of the recessed core wall. */

import { wallPoint } from '../core/brutalist-frame.ts';
import { type BlockFace, castBlock, EMBED } from '../core/cast-block.ts';
import type { FoldSite, FoldWall, TrayCourse } from '../core/fold-site.ts';

/** Height of a console below its slab, and the least one between slab and sill, in meters. */
const RISE = 1.15;
const MIN_RISE = 0.5;
/** Largest width of a console in meters. */
const WIDTH = 0.42;
/** Distance in meters of its tip behind the slab edge, and of its foot before the wall. */
const TIP = 0.22;
const FOOT = 0.14;
/** Shallowest balcony in meters that a console supports. */
const MIN_REACH = 0.5;

/** Middle and width of the pier between two windows of one wall. */
interface Pier {
	readonly u: number;
	readonly width: number;
}

/** Sets one console under every slab on each pier between two windows. */
export function castConsoles(site: FoldSite, rows: readonly TrayCourse[]): void {
	for (const [i, wall] of site.walls.entries()) {
		if (wall.frame.party) continue;
		const consoles = piers(wall);
		rows.forEach((course, j) => {
			const edge = rows[j + 1];
			if (!course.ribbon || !edge?.edge) return;
			const rise = Math.min(RISE, edge.y - rows[j - 1].y);
			if (rise >= MIN_RISE) consoles.forEach(carry(site, i, course, { ...edge, rise }));
		});
	}
}

/** Slab edge with the height of the consoles below it in meters. */
interface CarriedEdge extends TrayCourse {
	readonly rise: number;
}

function carry({ walls, streams }: FoldSite, index: number, head: TrayCourse, edge: CarriedEdge) {
	const { frame } = walls[index];
	const { recess = 0, terrace = 0 } = head;
	return ({ u, width }: Pier): void => {
		if (recess < MIN_REACH) return;
		const wall = head.inset + recess + (index === 0 && u > frame.width / 2 ? terrace : 0);
		const face = (low: number, high: number): BlockFace => [
			wallPoint(frame, u - width / 2, edge.y - edge.rise, low),
			wallPoint(frame, u + width / 2, edge.y - edge.rise, low),
			wallPoint(frame, u + width / 2, edge.y, high),
			wallPoint(frame, u - width / 2, edge.y, high)
		];
		const front = face(wall - FOOT, edge.inset + TIP);
		castBlock(streams.opaque, front, face(wall + EMBED, wall + EMBED));
	};
}

/** Piers that lie between two windows in the plane of the core wall, away from service shafts. */
function piers({ stations }: FoldWall): Pier[] {
	return stations.slice(1).flatMap((next, i) => {
		const station = stations[i];
		const free = station.fold === 1 && next.fold === 1 && !station.opening && next.opening;
		if (!free) return [];
		const width = Math.min(WIDTH, (next.u - station.u) * 0.8);
		return [{ u: (station.u + next.u) / 2, width }];
	});
}
