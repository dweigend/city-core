/** Sky-garden loggias: bays over several storeys where the slabs pull back around a tree. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, trace } from '../core/eco-curve.ts';
import type { FrameCell, FrameWall } from '../core/eco-frame.ts';
import { clamp, rollOf, type StoreyBand } from '../core/eco-layout.ts';
import { buildMember } from '../core/eco-member.ts';

/** Depths between which a tree has room, in meters. */
interface LoggiaDepth {
	readonly inset: number;
	readonly axis: number;
}

/** Every second bay of a group rises as a loggia, shifted by one bay per group. */
const RHYTHM = 2;
/** Share of a bay over which a slab returns to its full depth beside a loggia. */
const RAMP = 0.3;

/** Whether a cell is a loggia. Bays at building corners never are, so slabs meet there. */
export function isLoggia({ wall, bays }: FrameWall, { bay, group }: FrameCell): boolean {
	if (group.storeys.length < 2) return false;
	const isCorner = wall.facets === 1 && (bay === bays[0] || bay === bays[bays.length - 1]);
	return !isCorner && (bay.index + group.index) % RHYTHM === 1;
}

/** Share in `[0, 1]` by which a slab has pulled back at wall position `x`. */
export function loggiaShare(frame: FrameWall, storey: StoreyBand, x: number): number {
	const shares = frame.cells
		.filter((cell) => {
			// The lowest slab of a group carries the tree and stays.
			const isInside = cell.group.y0 < storey.y0 && storey.y1 <= cell.group.y1;
			return isInside && isLoggia(frame, cell);
		})
		.map(({ bay }) => {
			const distance = Math.max(bay.x0 - x, x - bay.x1, 0);
			const t = clamp(1 - distance / (RAMP * bay.width), 0, 1);
			return t * t * (3 - 2 * t);
		});
	return Math.max(0, ...shares);
}

/** Builds a tree with a straight trunk, branches and rounded crowns. */
export function buildLoggiaTree(
	frame: FrameWall,
	{ bay, group }: FrameCell,
	{ inset, axis }: LoggiaDepth
): void {
	const { context, tier, opaque } = frame;
	const { greenery } = context.params;
	const key = `${bay.key}/${group.index}`;
	const lean = (rollOf(tier, 'tree', key) - 0.5) * bay.width * 0.3;
	const z = Math.max(-inset + 0.45, axis + 0.45);
	const height = group.height * (0.62 + 0.2 * greenery);
	const [x, y0] = [bay.x + lean, group.y0];
	const top: Point = [x, y0 + height * 0.75, z];
	opaque.paint(0.3, 0.1, 0.8);
	buildMember(opaque, { path: [[x, y0, z], top], radius: (t) => 0.12 - 0.05 * t, sides: 3 });
	const size = Math.min(bay.width * 0.24, height * 0.24) * (0.6 + 0.4 * greenery);
	const crowns: readonly Point[] = [
		[x, y0 + height * 0.78, z],
		[x - size * 0.75, y0 + height * 0.56, z - 0.1],
		[x + size * 0.8, y0 + height * 0.62, z + 0.1]
	];
	opaque.paint(rollOf(tier, 'leaves', key), 0.74, 0.92);
	for (const center of crowns.slice(0, context.lod === 0 ? 3 : 1)) buildCrown(frame, center, size);
}

/** Rounded leaf mass around `center`. */
function buildCrown({ context, opaque }: FrameWall, [x, y, z]: Point, size: number): void {
	const [rows, sides] = context.lod === 0 ? [5, 7] : [3, 5];
	const path = trace(rows, (t): Point => [x, y + size * 0.85 * (2 * t - 1), z]);
	const radius = (t: number) => size * Math.max(0.3, Math.sin(Math.PI * (0.1 + 0.8 * t)));
	buildMember(opaque, { path, radius, sides, role: MaterialRole.accent });
}
