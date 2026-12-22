/** Pitched, crow-stepped and scroll gable silhouettes; the two gable ends share one ridge. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import type { Surface } from '../facade/surface-frame.ts';
import { PIER } from './historic-balcony.ts';
import type { Roof } from './historic-mansard.ts';
import { ramp } from './historic-params.ts';
import type { WallSite } from './historic-topology.ts';

/** Profile samples of a scroll gable and crow steps per side, at full and distant detail. */
const SCROLL_SAMPLES = 24;
const DISTANT_SCROLL_SAMPLES = 6;
const STEPS = 4;
const DISTANT_STEPS = 2;
/** Highest gable rise in meters before the pitch factor. */
const MAX_RISE = 5.8;
/** Detail levels from which the apex finial and the verge trim appear. */
const FINIAL_DETAIL = 0.45;
const VERGE_DETAIL = 0.05;

/** Resolved gable outline shared by every ridge segment. */
interface Gable {
	readonly samples: number;
	readonly steps: number;
	/** Crow-step weight in [0, 1]. */
	readonly stepped: number;
	/** Scroll weight in [0, 1]. */
	readonly scroll: number;
	/** Eave height the gable starts from. */
	readonly base: number;
	/** Depth of the gable plane and of the roof behind it (both negative or `0`). */
	readonly front: number;
	readonly back: number;
	/** Whether the ring has four edges, so an opposite gable closes the roof. */
	readonly rect: boolean;
	/** Detail level of verge and finial; `0` on party walls. */
	readonly relief: number;
}

/**
 * Raises one gable end; on a rectangular ring the two even edges each cover half the roof.
 * Party walls keep the bare fire-wall silhouette without verge or finial relief.
 */
export function gableEnd({ solid, wall, params }: WallSite, roof: Roof): void {
	const { width, scope, party } = wall;
	const { eave: base, inset, pitch } = roof;
	const ring = scope.profile[0].ring;
	const rect = ring.length === 4;
	if (rect && scope.context.edgeIndex % 2 !== 0) return;
	const depth = rect
		? Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]) * 0.5
		: inset + 0.32;
	const stepped = ramp(params.gable, 0.66, 0.8) * (1 - ramp(params.gable, 0.86, 0.98));
	const scroll = ramp(params.gable, 0.84, 1);
	const steps = solid.lod === 2 ? DISTANT_STEPS : STEPS;
	const samples = solid.lod === 2 && !rect ? 2 : sampleCount(solid.lod, steps, stepped, scroll);
	const relief = party ? 0 : params.detailLevel;
	const rise = Math.min(MAX_RISE, width * 0.42) * pitch * (1 + 0.12 * stepped);
	const gable = {
		samples,
		steps,
		stepped,
		scroll,
		base,
		front: -inset,
		back: -depth,
		rect,
		relief
	};
	ridge(solid, gable, width, rise);
	if (solid.lod || relief <= FINIAL_DETAIL) return;
	const apex = base + rise;
	const [left, right] = [width / 2 - 0.18, width / 2 + 0.18];
	const [behind, front] = [-inset - 0.09, 0.16 - inset];
	solid.prism(Role.trim, left, right, apex - 0.1, apex + 0.5 * pitch, behind, front, PIER);
}

/** Crow steps sample each step twice; scrolls need a fine curve, plain gables two segments. */
function sampleCount(lod: number, steps: number, stepped: number, scroll: number): number {
	if (stepped > 0.01) return steps * 4;
	if (scroll <= 0.01) return 2;
	return lod === 2 ? DISTANT_SCROLL_SAMPLES : SCROLL_SAMPLES;
}

/** Walks the outline from eave to eave, blending straight, stepped and scrolled rises. */
function ridge(surface: Surface, gable: Gable, width: number, rise: number): void {
	const { samples, steps, stepped, scroll, base, front } = gable;
	const half = width / 2 + front;
	let x = -front;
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
		slope(surface, gable, x, y, u, v);
		x = u;
		y = v;
	}
}

/** Wall infill, roof edge and verge trim of one outline segment from `(x, y)` to `(u, v)`. */
function slope(solid: Surface, gable: Gable, x: number, y: number, u: number, v: number): void {
	const { base, front: z, back, rect, relief } = gable;
	solid.quad(Role.wall, x, base, z, u, base, z, u, v, z, x, y, z);
	solid.extrude(Role.roof, x, y, u, v, z, back);
	if (!rect) solid.quad(Role.wall, u, base, back, x, base, back, x, y, back, u, v, back);
	if (solid.lod === 2 || relief < VERGE_DETAIL) return;
	solid.beam(Role.trim, x, y, u, v, 0.24 * relief, z + 0.05);
	solid.extrude(Role.trim, x, y, u, v, z + 0.06, z - 0.13);
}
