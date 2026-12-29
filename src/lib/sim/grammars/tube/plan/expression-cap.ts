/** Expression cap that keeps blended designs legible. */

import type { TubeAxes } from './tube-axes.ts';

/** Axes that compete for attention. */
const VOICES = ['frame', 'expose', 'transit', 'relief'] as const;
/** Largest sum of all voices before the weaker ones recede. */
const VOICE_CAP = 2.3;
/** How much of the excess even the leading voice gives up. */
const LEAD_SHARE = 1.15;

/**
 * Lets the dominant voice lead while the others recede above a total of `VOICE_CAP`. The result
 * changes continuously with the axes.
 */
export function capVoices(axes: TubeAxes): TubeAxes {
	const values = VOICES.map((name) => axes[name]);
	const excess = sum(values) - VOICE_CAP;
	if (excess <= 0) return axes;
	const lead = Math.max(...values) * LEAD_SHARE;
	const yields = values.map((value) => value * (lead - value));
	const total = sum(yields);
	const [frame, expose, transit, relief] = values.map((value, i) =>
		Math.max(0, value - (excess * yields[i]) / total)
	);
	return { ...axes, frame, expose, transit, relief };
}

function sum(values: readonly number[]): number {
	return values.reduce((total, value) => total + value, 0);
}
