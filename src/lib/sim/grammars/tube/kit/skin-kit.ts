/** Skin elements of one bay: glazing, ribbed runs, framed windows, louvers and distant cells. */

import type { TubeBrush } from '../core/tube-brush.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import { extrudeRibs, type RibSpec, ribProfile } from './rib-profile.ts';

/** Upright rectangle on a wall in meters. */
export interface WallRect {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
}

/** Ribs of one material over several storeys. */
export interface RibbedRun extends WallRect {
	readonly paint: TubePaint;
	readonly count: number;
	readonly depth: number;
	readonly fold: number;
	/** Free strip at both sides of the ribs in meters. */
	readonly inset: number;
}

/** Bay position and storey range of a distant rectangle, which the shader turns into cells. */
export interface DistantRect extends WallRect {
	readonly bays: readonly [from: number, to: number];
	readonly storeys: readonly [from: number, to: number];
	readonly paint: TubePaint;
}

const SPANDREL = 0.55;
/** Panes narrower than this need no further mullion, in meters. */
const LIGHT_WIDTH = 1.45;
/** Width and depth of a mullion in meters. */
const MULLION = 0.06;
const MULLION_DEPTH = 0.14;
/** Relief below this depth in meters is a flat sheet. */
export const FLAT_RELIEF = 0.02;
/** Rib widths above this need finer facets, in meters. */
const WIDE_RIB = 1.5;
/** Width of a window frame in meters. */
const WINDOW_EDGE = 0.09;

/** One pane over a petrol spandrel with a transom. */
export function glazedCell(brush: TubeBrush, rect: WallRect, paint: TubePaint): void {
	const { x0, x1, y0, y1 } = rect;
	const sill = y0 + Math.min(SPANDREL, (y1 - y0) / 3);
	brush.panel(PAINT.skin, x0, x1, y0, sill, 0);
	brush.panel(paint, x0, x1, sill, y1, 0);
	brush.box(PAINT.mullion, { x0, x1, y0: sill - 0.05, y1: sill + 0.05, z0: 0, z1: 0.1 });
}

/** Upright mullions of one bay over a run of glazed storeys. */
export function mullions(brush: TubeBrush, { x0, x1, y0, y1 }: WallRect): void {
	const lights = brush.lod > 0 ? 1 : Math.max(1, Math.round((x1 - x0) / LIGHT_WIDTH));
	for (let i = 0; i < lights; i++) {
		const x = x0 + ((x1 - x0) * i) / lights;
		brush.box(PAINT.mullion, { x0: x, x1: x + MULLION, y0, y1, z0: 0, z1: MULLION_DEPTH });
	}
}

/** Flutes, silos or pleats over a run of storeys; flat sheets when there is no depth. */
export function ribbedRun(brush: TubeBrush, run: RibbedRun): void {
	const { paint, y0, y1, depth, inset, count, fold } = run;
	const isFlat = depth < FLAT_RELIEF;
	if (isFlat || inset > 0) brush.panel(paint, run.x0, run.x1, y0, y1, 0);
	if (isFlat) return;
	const width = (run.x1 - run.x0 - inset * 2) / count;
	const steps = ribSteps(brush, width, fold);
	const spec: RibSpec = { x0: run.x0 + inset, x1: run.x1 - inset, count, depth, fold, steps };
	extrudeRibs(brush, paint, ribProfile(spec), [y0, y1]);
	if (!brush.hasJoints || width < WIDE_RIB) return;
	const ring = ribProfile({ ...spec, depth: depth * 1.03 });
	extrudeRibs(brush, PAINT.hardware, ring, [y1 - 0.12, y1 - 0.04]);
}

/** Box frame with a pane in its front. */
export function framedWindow(
	brush: TubeBrush,
	{ x0, x1, y0, y1 }: WallRect,
	z1: number,
	pane: TubePaint
): void {
	if (brush.lod === 0) brush.box(PAINT.mullion, { x0, x1, y0, y1, z0: 0, z1 });
	const [left, right] = [x0 + WINDOW_EDGE, x1 - WINDOW_EDGE];
	brush.panel(pane, left, right, y0 + WINDOW_EDGE, y1 - WINDOW_EDGE, z1 + 0.02);
}

/** Dark louver field in a frame, in front of mechanical rooms. */
export function louverField(brush: TubeBrush, { x0, x1, y0, y1 }: WallRect): void {
	brush.panel(PAINT.skin, x0, x1, y0, y1, 0);
	const field = { x0: x0 + 0.2, x1: x1 - 0.2, y0: y0 + 0.4, y1: y1 - 0.3, z0: 0, z1: 0.1 };
	brush.box(PAINT.louver, field);
}

/** Opaque rectangle whose UVs count bays and storeys for the shader. */
export function distantRect(brush: TubeBrush, rect: DistantRect): void {
	const { x0, x1, y0, y1, bays, storeys, paint } = rect;
	brush.polygon({ ...paint, shade: 0.85, isDistant: true }, [
		{ at: [x0, y0, 0], uv: [bays[0], storeys[0]] },
		{ at: [x1, y0, 0], uv: [bays[1], storeys[0]] },
		{ at: [x1, y1, 0], uv: [bays[1], storeys[1]] },
		{ at: [x0, y1, 0], uv: [bays[0], storeys[1]] }
	]);
}

/** Paint of a pane with a stable glow roll. */
export function panePaint(shade: number): TubePaint {
	return { ...PAINT.glass, shade };
}

function ribSteps({ lod }: TubeBrush, width: number, fold: number): number {
	if (width > WIDE_RIB) return [10, 6, 4][lod];
	return lod === 0 || fold > 0.5 ? 4 : 2;
}
