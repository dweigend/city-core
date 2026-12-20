/** Pitched, crow-stepped and scroll gable silhouettes; the two gable ends share one ridge. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface } from '../facade/surface-frame.ts';
import { type HistoricParams, ramp } from './historic-params.ts';
import type { Wall } from './historic-topology.ts';

/** Profile samples of a scroll gable at full and distant detail. */
const SCROLL_SAMPLES = 24;
const DISTANT_SCROLL_SAMPLES = 6;
/** Crow steps per gable side at full and distant detail. */
const STEPS = 4;
const DISTANT_STEPS = 2;
/** Highest gable rise in meters before the pitch factor. */
const MAX_RISE = 5.8;
/** Detail level from which the apex finial appears. */
const FINIAL_DETAIL = 0.45;
/** Detail level from which the verge trim appears. */
const VERGE_DETAIL = 0.05;
/** Finial faces: front, sides and back. */
const FINIAL = Face.front | Face.left | Face.right | Face.back;

/**
 * Raises one gable end; on a rectangular ring the two even edges each cover half the roof.
 * Party walls keep the bare fire-wall silhouette without verge or finial relief.
 *
 * @param surface - Opaque wall surface.
 * @param wall - Crowned wall.
 * @param base - Eave height of the gable in meters.
 * @param params - Validated coordinates.
 * @param inset - Mansard inset in meters the gable starts from.
 * @param pitch - Pitched-roof weight, in (0, 1].
 */
export function gableEnd(
	surface: Surface,
	wall: Wall,
	base: number,
	params: Readonly<HistoricParams>,
	inset: number,
	pitch: number
): void {
	const { width, scope } = wall;
	if (scope.profile[0].ring.length === 4 && scope.context.edgeIndex % 2 !== 0) return;
	const shape = gableShape(surface.lod, wall, base, params, inset, pitch);
	ridge(surface, shape);
	if (surface.lod || shape.relief <= FINIAL_DETAIL) return;
	const apex = base + shape.rise;
	const [left, right] = [width / 2 - 0.18, width / 2 + 0.18];
	const [back, front] = [-inset - 0.09, 0.16 - inset];
	surface.prism(Role.trim, left, right, apex - 0.1, apex + 0.5 * pitch, back, front, FINIAL);
}

/** Resolved gable outline shared by every ridge segment. */
interface GableShape {
	readonly width: number;
	readonly inset: number;
	readonly samples: number;
	readonly steps: number;
	/** Crow-step weight in [0, 1]. */
	readonly stepped: number;
	/** Scroll weight in [0, 1]. */
	readonly scroll: number;
	readonly base: number;
	readonly rise: number;
	/** Depth of the roof behind the gable (negative). */
	readonly back: number;
	readonly rect: boolean;
	/** Detail level of verge trim; `0` on party walls. */
	readonly relief: number;
}

/** Blends the stepped and scrolled weights and the roof depth behind the gable. */
function gableShape(
	lod: number,
	wall: Wall,
	base: number,
	params: Readonly<HistoricParams>,
	inset: number,
	pitch: number
): GableShape {
	const ring = wall.scope.profile[0].ring;
	const rect = ring.length === 4;
	const depth = rect
		? Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]) * 0.5
		: inset + 0.32;
	const stepped = ramp(params.gable, 0.66, 0.8) * (1 - ramp(params.gable, 0.86, 0.98));
	const scroll = ramp(params.gable, 0.84, 1);
	const steps = lod === 2 ? DISTANT_STEPS : STEPS;
	return {
		width: wall.width,
		inset,
		samples: sampleCount(lod, rect, steps, stepped, scroll),
		steps,
		stepped,
		scroll,
		base,
		rise: Math.min(MAX_RISE, wall.width * 0.42) * pitch * (1 + 0.12 * stepped),
		back: -depth,
		rect,
		relief: wall.party ? 0 : params.detailLevel
	};
}

/** Crow steps sample each step twice; scrolls need a fine curve, plain gables two segments. */
function sampleCount(
	lod: number,
	rect: boolean,
	steps: number,
	stepped: number,
	scroll: number
): number {
	if (lod === 2 && !rect) return 2;
	if (stepped > 0.01) return steps * 4;
	if (scroll <= 0.01) return 2;
	return lod === 2 ? DISTANT_SCROLL_SAMPLES : SCROLL_SAMPLES;
}

/** Walks the outline from eave to eave, blending straight, stepped and scrolled rises. */
function ridge(surface: Surface, shape: GableShape): void {
	const { width, inset, samples, steps, stepped, scroll, base, rise } = shape;
	const half = width / 2 - inset;
	let x = inset;
	let y = base;
	for (let i = 1; i <= samples; i++) {
		const fromEave = Math.min(i, samples - i);
		const level =
			samples === steps * 4 ? Math.floor(fromEave / 2) / steps : (2 * fromEave) / samples;
		const curve =
			0.35 * ramp(level, 0.03, 0.49) +
			0.46 * ramp(level, 0.49, 0.84) +
			0.19 * Math.sqrt(Math.max(0, 1 - ((1 - level) / 0.19) ** 2));
		const stair = (Math.ceil(fromEave / 2) / steps - level) * stepped;
		const u = width / 2 + (i <= samples / 2 ? -1 : 1) * half * (1 - level);
		const v = base + rise * ((level + stair) * (1 - scroll) + curve * scroll);
		slope(surface, shape, x, y, u, v);
		x = u;
		y = v;
	}
}

/** Wall infill, roof edge and verge trim of one outline segment from `(x, y)` to `(u, v)`. */
function slope(
	surface: Surface,
	shape: GableShape,
	x: number,
	y: number,
	u: number,
	v: number
): void {
	const { base, back, rect, relief } = shape;
	const z = -shape.inset;
	surface.quad(Role.wall, x, base, z, u, base, z, u, v, z, x, y, z);
	surface.quad(Role.roof, x, y, z, u, v, z, u, v, back, x, y, back);
	if (!rect) surface.quad(Role.wall, u, base, back, x, base, back, x, y, back, u, v, back);
	if (surface.lod === 2 || relief < VERGE_DETAIL) return;
	surface.beam(Role.trim, x, y, u, v, 0.24 * relief, z + 0.05);
	surface.quad(Role.trim, x, y, z + 0.06, u, v, z + 0.06, u, v, z - 0.13, x, y, z - 0.13);
}
