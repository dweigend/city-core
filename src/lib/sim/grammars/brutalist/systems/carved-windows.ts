/** Lays floor-owned windows into the solid parts of carved walls and into upright cut faces. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { hashSeed } from '../../../seeded-random.ts';
import type { ChartRect, FoldBounds } from '../brutalist-frame.ts';
import { voidSpan } from '../brutalist-ring.ts';
import type { TierDesign } from '../brutalist-tier.ts';
import { insetCell, signedArea } from '../core/convex-cell.ts';
import { castableHole, clipAxis } from '../core/planar-holes.ts';
import type { FoldWall } from '../fold-wall.ts';

/** Sill and lintel as shares of a storey. */
const SILL = 0.26;
const LINTEL = 0.16;
/** Solid concrete between a window and the mouth or the edges of a cut, in meters. */
const WEB = 0.6;
const MIN_WIDTH = 0.6;

/** Clear heights of all windows between the base and the crown. */
function storeys({ base, head, floor, datum }: FoldBounds): Pick<ChartRect, 'low' | 'high'>[] {
	const first = Math.ceil((base - datum) / floor - 1e-6);
	const last = Math.floor((head - datum) / floor + 1e-6);
	return Array.from({ length: Math.max(0, last - first) }, (_, i) => ({
		low: datum + (first + i + SILL) * floor,
		high: datum + (first + i + 1 - LINTEL) * floor
	}));
}

/**
 * Opens seeded bays over groups of `order` storeys and leaves out every window near a mouth.
 *
 * @param mouths - Convex cut outlines in the chart of the wall.
 */
export function wallWindows(
	walls: readonly FoldWall[],
	index: number,
	bounds: FoldBounds,
	{ solid, order }: TierDesign,
	depth: number,
	mouths: readonly Vector2[][],
	seed: number
): Vector2[][] {
	const { frame, pitch } = walls[index];
	const frames = walls.map((wall) => wall.frame);
	const [start, end] = voidSpan(frames, index, depth);
	const half = (pitch * (1 - solid / 2)) / 2;
	return storeys(bounds).flatMap(({ low, high }, row) =>
		Array.from({ length: Math.round(frame.width / pitch) }, (_, bay) => {
			const key = `${frame.key}/${bay}/${Math.floor(row / order)}`;
			if (hashSeed(seed, 'carved-window', key) / 2 ** 32 >= 1.35 - solid) return [];
			const middle = (bay + 0.5) * pitch;
			const left = Math.max(start, middle - half);
			const rect = { left, right: Math.min(end, middle + half), low, high };
			const clear = mouths.every((mouth) => signedArea(clipped(mouth, rect, WEB)) < 1e-6);
			return clear && rect.right - left >= MIN_WIDTH ? corners(rect) : [];
		}).filter((ring) => ring.length > 0)
	);
}

/** Divides an upright cut face into one window per storey that follows its slanted edges. */
export function cutWindows(face: readonly Vector2[], bounds: FoldBounds): Vector2[][] {
	const inner = insetCell(face, WEB);
	if (inner.length === 0) return [];
	const [left, right] = [Math.min, Math.max].map((pick) => pick(...inner.map(({ x }) => x)));
	return storeys(bounds)
		.map(({ low, high }) => castableHole(clipped(inner, { left, right, low, high }, 0)))
		.filter((ring) => ring !== undefined);
}

function clipped(ring: readonly Vector2[], rect: ChartRect, margin: number): Vector2[] {
	const { left, right, low, high } = rect;
	const sides = clipAxis(clipAxis(ring, 'x', left - margin, 1), 'x', right + margin, -1);
	return clipAxis(clipAxis(sides, 'y', low - margin, 1), 'y', high + margin, -1);
}

function corners({ left, right, low, high }: ChartRect): Vector2[] {
	return [
		new Vector2(left, low),
		new Vector2(right, low),
		new Vector2(right, high),
		new Vector2(left, high)
	];
}
