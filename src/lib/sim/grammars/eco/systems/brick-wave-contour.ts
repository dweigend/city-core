/** Contour of the brick wave: its rising and falling crest, its bulge and the openings in it. */

import { type FrameWall, gradedAt } from '../core/eco-frame.ts';
import { type BaySpan, clamp, rollOf, type StoreyBand } from '../core/eco-layout.ts';
import type { WaveDetail } from './brick-wave-detail.ts';

/** Wall depths and course measures of the masonry, in meters. */
export interface WaveFrame extends FrameWall {
	readonly inset: number;
	/** Largest projection of the masonry. */
	readonly reach: number;
	readonly detail: WaveDetail;
}

/** One bay of a masonry balcony, in meters; all functions take a wall position. */
export interface WaveBay {
	readonly bay: BaySpan;
	/** Opening of a closed crest; a bay without one dips to a parapet. */
	readonly opening: WaveOpening | null;
	/** Lower edge of the corbelling and of the smooth front above it. */
	readonly root: number;
	readonly foot: number;
	/** Floor of the balcony behind the masonry. */
	readonly floor: number;
	readonly top: (x: number) => number;
	readonly front: (x: number) => number;
}

/** Opening in a crest: a porous spandrel or a deep eye window. */
export interface WaveOpening {
	readonly kind: 'jaali' | 'eye';
	readonly x: number;
	readonly half: number;
	readonly low: (x: number) => number;
	readonly high: (x: number) => number;
}

/** Height of the corbelled soffit and of the slab band above it. */
export const CORBEL = 0.44;
export const SLAB_BAND = 0.26;
/** Share of the half bay that an opening may take. */
const OPENING = 0.76;
const MIN_PARAPET = 0.75;

/** Plans one bay; crests and dips alternate along the wall and from storey to storey. */
export function planWaveBay(frame: WaveFrame, bay: BaySpan, storey: StoreyBand): WaveBay {
	const { context, tier, reach } = frame;
	const { solid } = context.params;
	const { y0, y1, height, index } = storey;
	const isGround = y0 <= tier.facadeY0 + 1e-3;
	const isCrest = (bay.index + index) % 2 === 0;
	const root = isGround ? y0 : y0 - SLAB_BAND - CORBEL;
	const foot = root + CORBEL;
	// All bays share the height and the slope of the wave at their borders.
	const wave = (x: number) => {
		const crest = Math.cos((Math.PI * (x - bay.x)) / bay.width);
		return isCrest ? crest : -crest;
	};
	const middle = y0 + (0.44 + 0.16 * solid) * height;
	const limits = [Math.max(foot, y0) + MIN_PARAPET, y1 - SLAB_BAND] as const;
	const floor = isGround ? foot : y0 + 0.02;
	const top = (x: number) => clamp(middle + 0.34 * height * wave(x), ...limits);
	const front = (x: number) => {
		const bulge = reach * (0.66 + 0.34 * wave(x));
		return gradedAt(frame, bulge, [x, y0], [reach * 0.2, reach * 1.25]);
	};
	const opening = isCrest ? planOpening(frame, { bay, floor, top }, index) : null;
	return { bay, opening, root, foot, floor, top, front };
}

/** Plans the opening of a crest; a high activity replaces more spandrels with eyes. */
function planOpening(
	{ context, tier }: WaveFrame,
	{ bay, floor, top }: Pick<WaveBay, 'bay' | 'floor' | 'top'>,
	level: number
): WaveOpening {
	const { activity } = context.params;
	const isEye = rollOf(tier, 'eye', `${bay.key}/${level}`) < 0.1 + 0.4 * activity;
	const half = (bay.width / 2) * OPENING * (isEye ? 0.8 : 1);
	const sill = floor + 0.3;
	const middle = (sill + top(bay.x) - 0.3) / 2;
	const side = (x: number) => Math.min(1, Math.abs((x - bay.x) / half));
	if (isEye) {
		const rise = (x: number) => (middle - sill) * 0.92 * (1 - side(x) ** 2.2);
		const high = (x: number) => middle + 0.1 + rise(x);
		return { kind: 'eye', x: bay.x, half, low: (x) => middle + 0.1 - rise(x) * 0.8, high };
	}
	// The head follows the wave above it, the sill swings against it.
	const low = (x: number) => sill + 0.28 * side(x) ** 2;
	const high = (x: number) => Math.max(low(x) + 0.25, top(x) - 0.3 - 0.35 * side(x) ** 2);
	return { kind: 'jaali', x: bay.x, half, low, high };
}
