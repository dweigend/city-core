/**
 * Maps the succession year to the growth of each layer. These values are live inputs, so scrubbing
 * through the years never touches a plan (A8).
 *
 * Year 2 shows crusts and moss, year 8 grasses, saplings and young climbers and year 18 the full
 * canopy. After that only crowns and moss keep growing.
 */

import { clamp, smoothstep } from 'three/src/math/MathUtils.js';

/** Growth of every layer in [0, 1] at one point in time. */
export interface LayerGrowth {
	/** Birth clock of the pioneer plan. */
	readonly pioneers: number;
	readonly climbers: number;
	readonly hanging: number;
	readonly decks: number;
	readonly trees: number;
}

/** Simulated succession years. */
export const SUCCESSION_HORIZON = 30;
/** Clock value of a pioneer cohort that arrives in the last year. */
export const LAST_BIRTH = 0.6;
/** Years between which climbing stands arrive. */
export const CLIMBER_ARRIVAL = { earliest: 2, latest: 9 } as const;
/** Clock span in which a crust or cushion reaches full size, here five years. */
export const PIONEER_MATURATION = (LAST_BIRTH * 5) / SUCCESSION_HORIZON;

const CLIMBER_MATURITY = 18;
/** Years that a crust grows invisibly thin before its recorded arrival. */
const PIONEER_LEAD = 2;

/** Growth of all layers at a succession year in [0, 30]. */
export function layerGrowth(years: number): LayerGrowth {
	return {
		pioneers: pioneerClock(Math.min(SUCCESSION_HORIZON, years + PIONEER_LEAD)),
		climbers: climberClock(years),
		hanging: smoothstep(years, 1, 17),
		decks: 0.05 + 0.95 * smoothstep(years, -2, 18),
		trees: 0.48 + 0.52 * smoothstep(years, 0, 20)
	};
}

/** Clock value of the climbing layer; arrival years use the same clock. */
export function climberClock(years: number): number {
	const { earliest } = CLIMBER_ARRIVAL;
	return clamp((years - earliest) / (CLIMBER_MATURITY - earliest), 0, 1);
}

/** Clock value of the pioneer layer; birth years use the same clock. */
export function pioneerClock(years: number): number {
	return (LAST_BIRTH * years) / SUCCESSION_HORIZON;
}
