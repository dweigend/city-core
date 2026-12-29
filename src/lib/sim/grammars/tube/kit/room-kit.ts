/** Room module that hangs in the exoskeleton. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { BoxSpec } from '../core/tube-types.ts';
import type { TubePaint } from '../tube-paints.ts';

/** Room in a frame cell between floor and roof trays. */
export interface RoomModule extends BoxSpec {
	/** Paint of trays and corner posts. */
	readonly paint: TubePaint;
	/** Paint of the front and both sides. */
	readonly infill: TubePaint;
}

/** Height of the trays and distance of the infill from their edge in meters. */
const TRAY = 0.16;
const INSET = 0.06;
/** Distance and width of the front posts in meters. */
const POST_PITCH = 1.4;
const POST = 0.1;

/** Cantilevered box with colored trays, posts and translucent, clear or solid sides. */
export function roomModule(brush: TubeBrush, room: RoomModule): void {
	const { x0, x1, y0, y1, z0, z1, paint, infill } = room;
	if (brush.lod === 2) {
		brush.box(infill, room);
		return;
	}
	const [low, high] = [y0 + TRAY, y1 - TRAY];
	brush.box(paint, { x0, x1, z0, z1, y0, y1: low });
	brush.box(paint, { x0, x1, z0, z1, y0: high, y1 });
	const [left, right, front] = [x0 + INSET, x1 - INSET, z1 - INSET];
	brush.panel(infill, left, right, low, high, front);
	const side = (x: number, from: number, to: number) =>
		brush.face(infill, [x, low, from], [x, low, to], [x, high, to], [x, high, from]);
	side(right, front, z0);
	side(left, z0, front);
	if (brush.lod === 1) return;
	const posts = Math.max(1, Math.round((x1 - x0) / POST_PITCH));
	for (let i = 0; i <= posts; i++) {
		const x = x0 + ((x1 - x0 - POST) * i) / posts;
		brush.box(paint, { x0: x, x1: x + POST, y0: low, y1: high, z0: z1 - POST, z1 });
	}
}
