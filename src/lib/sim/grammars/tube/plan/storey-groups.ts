/** Seeded vertical bands of storeys that share one partition into clusters. */

import type { StoreyBand } from '../../facade/storey-bays.ts';
import type { TubeTier } from '../core/tube-types.ts';
import { rollOf } from './part-ranks.ts';

/** Storeys of one band and its place in the tier. */
export interface StoreyBandGroup {
	readonly index: number;
	readonly storeys: readonly StoreyBand[];
	readonly isBase: boolean;
	readonly isTop: boolean;
}

/** Longest band in storeys. */
const MAX_BAND = 4;

/** Stacks storeys into bands of two to four. */
export function divideBands(tier: TubeTier): StoreyBandGroup[] {
	const groups: StoreyBand[][] = [];
	const rest = [...tier.facadeStoreys];
	while (rest.length > 0) {
		const size = 2 + Math.floor(rollOf(tier, 'band', groups.length) * (MAX_BAND - 1));
		groups.push(rest.splice(0, rest.length - size < 2 ? rest.length : size));
	}
	return groups.map((storeys, index) => {
		const isBase = tier.isGround && index === 0;
		return { index, storeys, isBase, isTop: index === groups.length - 1 };
	});
}
