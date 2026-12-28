/** Vertical specialization of the solar gallery: every bay column keeps one use over all storeys. */

import type { FrameWall } from '../core/eco-frame.ts';
import { type BaySpan, rollOf, type StoreyBand } from '../core/eco-layout.ts';
import type { EcoTopology } from '../eco-params.ts';

/**
 * Use of a gallery bay: an open stair, a braced shaft with climbing plants, a calm balcony, a
 * balcony below two awnings, or one with a light trellis.
 */
export type GalleryUse = 'stair' | 'shaft' | 'calm' | 'awnings' | 'trellis';

/** Bays per rhythm around a drum: one stair and two shafts. */
const DRUM_RHYTHM = 6;
/** Greenery from which a wide wall carries a second shaft. */
const LUSH = 0.4;

/** Use of one bay in one storey. */
export function galleryUse(
	frame: FrameWall,
	topology: EcoTopology,
	bay: BaySpan,
	{ index: level }: StoreyBand
): GalleryUse {
	const column = columnUse(frame, bay);
	if (column !== 'calm' || topology !== 'diamond') return column;
	const course = Math.floor(level / frame.context.params.order);
	return (bay.index + course) % 2 === 0 ? 'awnings' : 'trellis';
}

function columnUse(frame: FrameWall, bay: BaySpan): GalleryUse {
	return frame.wall.facets > 1 ? drumUse(frame, bay) : wallUse(frame, bay);
}

/** Repeats one stair and two shafts around a drum. */
function drumUse({ tier }: FrameWall, { index }: BaySpan): GalleryUse {
	const offset = Math.floor(rollOf(tier, 'stair', 'drum') * DRUM_RHYTHM);
	const place = (index + offset) % DRUM_RHYTHM;
	if (place === 0) return 'stair';
	return place === 1 || place === 4 ? 'shaft' : 'calm';
}

/** Stair and shafts by the seed of the tier; walls with fewer than four bays keep no stair. */
function wallUse({ context, tier, wall, borders }: FrameWall, { index }: BaySpan): GalleryUse {
	const count = borders.length - 1;
	const roll = rollOf(tier, 'stair', wall.edgeIndex);
	if (count < 4) return count > 1 && index === Math.floor(roll * count) ? 'shaft' : 'calm';
	// The stair stays off the corners, and a shaft stands next to it.
	const stair = 1 + Math.floor(roll * (count - 2));
	if (index === stair) return 'stair';
	const shafts = [stair + 1 < count - 1 ? stair + 1 : stair - 1];
	if (context.params.greenery > LUSH && count > 4) shafts.push(stair < count / 2 ? count - 1 : 0);
	return shafts.includes(index) ? 'shaft' : 'calm';
}
