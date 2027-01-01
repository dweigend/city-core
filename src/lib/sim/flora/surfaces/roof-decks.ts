/** Turns roof scopes into planting decks and leaves out everything that stands on them. */

import type { Scope } from '../../envelope/envelope-scope.ts';
import type { DeckSurface, Occluder, SurfaceFrame, SurfaceRect } from '../contracts/surfaces.ts';
import type { RoofCover } from './facade-reading.ts';

/** Height of the deck above the roof surface in meters. */
const DECK_LIFT = 0.06;
/** Unplanted border along the parapet in meters. */
const PARAPET_INSET = 0.45;
/** Gap in meters between plants and the walls of an upper tier. */
const TIER_GAP = 0.35;
const MIN_AREA = 6;
/** Covered share from which a roof counts as built over, for example below a mansard. */
const MAX_COVER = 0.5;
const RUNOFF_COEFF = 0.62;

/** Returns the planting deck of a roof, or nothing where the roof is small, sloped or built over. */
export function roofDeck(
	root: Scope,
	building: string,
	cover: RoofCover | undefined,
	occluders: readonly Occluder[]
): DeckSurface[] {
	const { u, v, w } = root;
	const [width, depth] = root.size;
	if (w[1] <= 0.9 || width * depth < MIN_AREA || (cover?.share ?? 0) > MAX_COVER) return [];
	const [x, y, z] = root.origin;
	const isPlantable = (rect: SurfaceRect) =>
		rect.u1 > PARAPET_INSET &&
		rect.v1 > PARAPET_INSET &&
		rect.u0 < width - PARAPET_INSET &&
		rect.v0 < depth - PARAPET_INSET;
	const bodies = [
		...occluders.flatMap((tier) => tierFootprint(root, tier)),
		...(cover?.rects ?? [])
	];
	return [
		{
			key: `${building}/${root.context.wallKey}/deck`,
			building,
			origin: [x + w[0] * DECK_LIFT, y + w[1] * DECK_LIFT, z + w[2] * DECK_LIFT],
			...{ u, v, w, width, depth },
			margin: PARAPET_INSET,
			obstacles: bodies.filter(isPlantable),
			runoffCoeff: RUNOFF_COEFF
		}
	];
}

/** Footprint of a tier that rises from this roof, in deck meters. */
function tierFootprint(root: Scope, tier: Occluder): SurfaceRect[] {
	const roofY = root.origin[1];
	if (tier.topY <= roofY + 0.2 || tier.bottomY > roofY + 0.35) return [];
	return footprintOn(root, [root.size[0], root.size[1]], tier);
}

/** Bounds of a tier in the frame of a level surface, or nothing when it stands beside it. */
export function footprintOn(
	{ origin, u, v }: SurfaceFrame,
	size: readonly [width: number, depth: number],
	tier: Occluder
): SurfaceRect[] {
	const along = (axis: readonly number[]) =>
		tier.ring.map(([x, z]) => (x - origin[0]) * axis[0] + (z - origin[2]) * axis[2]);
	const [us, vs] = [along(u), along(v)];
	const u0 = Math.max(0, Math.min(...us) - TIER_GAP);
	const u1 = Math.min(size[0], Math.max(...us) + TIER_GAP);
	const v0 = Math.max(0, Math.min(...vs) - TIER_GAP);
	const v1 = Math.min(size[1], Math.max(...vs) + TIER_GAP);
	return u1 - u0 < 0.2 || v1 - v0 < 0.2 ? [] : [{ u0, v0, u1, v1 }];
}
