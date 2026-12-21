/** Member sizes and tones of the structural systems, shared with the distant wall pattern. */

import type { IndustrialParams } from './industrial-params.ts';
import type { IndustrialTone } from './industrial-surfaces.ts';

/** Section sizes of one structural system in meters. */
export interface StructureSpec {
	/** Widths of corner piers and of bay mullions or diagrid legs. */
	readonly pier: number;
	readonly mullion: number;
	/** Reference relief; piers, mullions and belts take fixed shares of it. */
	readonly depth: number;
	/** Height of a floor belt. */
	readonly belt: number;
	readonly tone: IndustrialTone;
}

/** Anchorage of piers, mullions and diagrid legs behind the wall face, closing the shadow gap. */
export const RIB_BACK = -0.04;

/** Sizes per structural system. */
export const STRUCTURE_SPECS: Readonly<Record<IndustrialParams['structure'], StructureSpec>> =
	Object.freeze({
		flush: { pier: 0.18, mullion: 0, depth: 0.09, belt: 0.12, tone: 'trim' },
		pilasters: { pier: 0.55, mullion: 0.24, depth: 0.31, belt: 0.23, tone: 'trim' },
		'steel-grid': { pier: 0.37, mullion: 0.11, depth: 0.22, belt: 0.19, tone: 'metal' },
		'deep-concrete': { pier: 0.69, mullion: 0.31, depth: 0.4, belt: 0.31, tone: 'trim' },
		diagrid: { pier: 0.36, mullion: 0.13, depth: 0.2, belt: 0.2, tone: 'metal' }
	});
