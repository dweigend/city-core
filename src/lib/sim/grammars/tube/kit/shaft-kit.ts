/** Upright circulation shafts: ribbed service drums and glazed stair cylinders with bridges. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { Point } from '../core/tube-types.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import { type PipeStyle, pipe } from './pipe.ts';

/** Upright cylinder next to a wall. */
export interface DrumShaft {
	readonly x: number;
	/** Distance of the axis from the wall. */
	readonly z: number;
	readonly radius: number;
	/** Heights of the foot, all floors and the top. */
	readonly levels: readonly number[];
	readonly paint: TubePaint;
}

/** Half the width of the widest bridge and its clear height in meters. */
export const BRIDGE_HALF = 0.8;
export const BRIDGE_HEIGHT = 2.3;
const DRUM_SIDES = [16, 8, 6] as const;
/** Treads per storey of a glazed stair. */
const TREADS = 12;

/** Stacked ribbed drums on a slimmer core, joined to every floor by a glazed bridge. */
export function serviceDrums(brush: TubeBrush, shaft: DrumShaft): void {
	const { radius, levels, paint } = shaft;
	const sides = DRUM_SIDES[brush.lod];
	const top = levels[levels.length - 1];
	if (brush.lod === 2) {
		upright(brush, shaft, [levels[0], top], { paint, radius, sides });
		return;
	}
	upright(brush, shaft, [levels[0], top + 0.5], { paint, radius: radius * 0.78, sides });
	const band = { paint: PAINT.hardware, radius: radius * 1.03, sides };
	for (let i = 0; i + 1 < levels.length; i++) {
		const [y0, y1] = [levels[i] + 0.3, levels[i + 1] - 0.12];
		upright(brush, shaft, [y0, y1], { paint, radius, sides });
		const bands = brush.hasJoints ? [y0 + 0.1, y1 - 0.1] : [];
		for (const y of bands) upright(brush, shaft, [y - 0.05, y + 0.05], band);
		bridge(brush, shaft, levels[i], levels[i + 1]);
	}
}

/** Clear cylinder with floor rings, a central pole and helical treads. */
export function glazedStairDrum(brush: TubeBrush, shaft: DrumShaft): void {
	const { radius, levels, paint } = shaft;
	const sides = DRUM_SIDES[brush.lod];
	const [bottom, top] = [levels[0], levels[levels.length - 1]];
	upright(brush, shaft, [bottom, top], { paint: PAINT.capsule, radius, sides });
	upright(brush, shaft, [top, top + 0.2], { paint, radius: radius * 1.06, sides });
	if (brush.lod === 2) return;
	upright(brush, shaft, [bottom, top], { paint, radius: 0.12 });
	for (let i = 0; i + 1 < levels.length; i++) {
		const y = levels[i];
		upright(brush, shaft, [y, y + 0.12], { paint, radius: radius * 1.04, sides });
		bridge(brush, shaft, y, levels[i + 1]);
		if (brush.lod === 0) helix(brush, shaft, y, levels[i + 1]);
	}
}

/** Glazed box on a solid deck between the wall and a drum or tube, below the next floor `y1`. */
export function bridge(
	brush: TubeBrush,
	{ x, z, radius }: Pick<DrumShaft, 'x' | 'z' | 'radius'>,
	y0: number,
	y1: number
): void {
	const half = Math.min(BRIDGE_HALF, radius * 0.6);
	const span = { x0: x - half, x1: x + half, z0: 0, z1: z - brush.depthAt(y0, radius * 0.7) };
	const top = Math.min(y1 - 0.2, y0 + BRIDGE_HEIGHT);
	brush.box(PAINT.grate, { ...span, y0: y0 - 0.06, y1: y0 + 0.08 });
	brush.box(PAINT.glass, { ...span, y0: y0 + 0.08, y1: top });
}

/** Vertical pipe on the axis of a shaft. */
function upright(
	brush: TubeBrush,
	{ x, z }: DrumShaft,
	[y0, y1]: readonly [bottom: number, top: number],
	style: PipeStyle
): void {
	const path: Point[] = [
		[x, y0, z],
		[x, y1, z]
	];
	pipe(brush, path, style);
}

function helix(brush: TubeBrush, { x, z, radius }: DrumShaft, y0: number, y1: number): void {
	for (let i = 0; i < TREADS; i++) {
		const angle = (i / TREADS) * Math.PI * 2;
		const y = y0 + ((y1 - y0) * (i + 1)) / TREADS;
		const rim: Point = [x + Math.cos(angle) * radius * 0.9, y, z + Math.sin(angle) * radius * 0.9];
		brush.anchored([x, y, z]).bar(PAINT.grate, [x, y, z], rim, 0.3, 0.06);
	}
}
