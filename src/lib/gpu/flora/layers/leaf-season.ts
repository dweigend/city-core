/** Calendar bounds of deciduous leaves, so that a bare draw costs nothing (A8). */

import { MathUtils } from 'three/webgpu';
import { SPECIES_LIST } from '../../../sim/flora/contracts/species-catalog.ts';

const YEAR = 365;
/** Encloses the days by which patches and single leaves differ, with ample slack. */
const MARGIN = 32;

/** Whether any leaf of a deciduous species can be attached on a day of the year. */
export function hasLeaves(species: number, dayOfYear: number): boolean {
	const { flushDay, dropDay, dropSpan } = SPECIES_LIST[species].calendar;
	const start = flushDay - MARGIN;
	const span = dropDay + dropSpan + MARGIN - start;
	return MathUtils.euclideanModulo(dayOfYear - start, YEAR) <= span;
}
