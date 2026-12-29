/** Closed low-poly stand-in for the shell and skin of a lofted tier with dense rings. */

import type { ProfileStation } from '../../../envelope/volume-profile.ts';
import type { Vec2 } from '../../../ports.ts';
import type { StoreyBand } from '../../facade/storey-bays.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import type { TierLoft } from './tier-loft.ts';
import { fillRing, tierBrush } from './tier-shell.ts';
import type { Corner, DrawContext, TubeTier } from './tube-types.ts';
import { fromTier } from './wall-frame.ts';

/** Corners and stations that merge into one. */
const STRIDE = 2;
/** Rings with fewer corners keep all of them. */
const MIN_DENSE = 16;

/** Look of the coarse walls. */
export interface CoarseSkin {
	readonly roof: TubePaint;
	/** Bays of one planned wall. */
	readonly bays: number;
	/** Distant paint of a wall at a tier-local height; missing where no skin is planned. */
	readonly paintAt: (edge: number, y: number) => TubePaint | undefined;
}

/** Draws walls, tip and both caps through every other corner and station. */
export function coarseShell(
	context: DrawContext,
	tier: TubeTier,
	loft: TierLoft,
	skin: CoarseSkin
): void {
	const brush = tierBrush(context, tier);
	const rings = coarseRings(tier, loft);
	const edges = loft.reference.length;
	const corners = loft.reference.map((_, i) => i).filter((i) => i % cornerStride(edges) === 0);
	rings.slice(1).forEach((upper, k) => {
		const lower = rings[k];
		const middle = (lower.y + upper.y) / 2;
		corners.forEach((from, i) => {
			const to = corners[i + 1] ?? edges;
			const corner = ({ y, ring }: ProfileStation, index: number): Corner => {
				const [x, z] = ring[index % edges];
				const uv: Vec2 = [index * skin.bays, storeyAt(tier.storeys, y)];
				return { at: fromTier(brush.wall, [x, y, z]), uv };
			};
			const wall = skin.paintAt(from, middle) ?? PAINT.concrete;
			const paint = middle > tier.height ? skin.roof : wall;
			const base = [corner(lower, from), corner(lower, to)];
			brush.polygon(paint, [...base, corner(upper, to), corner(upper, from)]);
		});
	});
	const cap = ({ y, ring }: ProfileStation) => ({ y, ring: corners.map((i) => ring[i]) });
	fillRing(brush, cap(rings[0]), PAINT.soffit, false);
	fillRing(brush, cap(rings[rings.length - 1]), skin.roof, true);
}

/** Rising rings from the floor to the roof or tip; the ends of the facade always stay. */
function coarseRings(tier: TubeTier, { stations, tip }: TierLoft): ProfileStation[] {
	const { roof = tier } = tier;
	const top = { y: roof.height, ring: roof.volume.ring };
	const isTip = roof.isCovered && !tier.isCovered;
	const rings = [
		{ y: 0, ring: stations[0].ring },
		...thinned(stations),
		...(isTip ? thinned(tip) : [top])
	];
	return rings.filter(({ y }, i) => i === 0 || y > rings[i - 1].y);
}

/** Every other ring and the last one. */
function thinned(rings: readonly ProfileStation[]): readonly ProfileStation[] {
	return rings.filter((_, i) => i % STRIDE === 0 || i === rings.length - 1);
}

function cornerStride(count: number): number {
	return count < MIN_DENSE ? 1 : STRIDE;
}

/** Continuous storey number at a height. */
function storeyAt(storeys: readonly StoreyBand[], y: number): number {
	const storey = storeys.find(({ y1 }) => y <= y1) ?? storeys[storeys.length - 1];
	return storey.index + (y - storey.y0) / storey.height;
}
