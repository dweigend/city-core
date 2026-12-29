/** Smooth scalar fields over a whole building; they continue across corners, drums and tiers. */

import type { Extent } from '../../facade/facade-site.ts';
import type { EcoField } from '../eco-params.ts';
import { clamp, type EcoTier, type EcoWall } from './eco-layout.ts';

/** Target length of one horizontal wave in meters. */
const WAVE_LENGTH = 14;
/** Waves between ground and crown; they turn the field into a diagonal pattern. */
const WAVE_RISE = 1;
/** Share of the sun field that comes from the orientation; the rest rises with the height. */
const SUN_SHARE = 0.75;

/**
 * Evaluates a field at a wall position in tier-local meters.
 *
 * `up` and `down` run between ground and crown, `east` and `west` across the footprint, `sun` from
 * the shaded to the sunlit side and `wave` diagonally around the building.
 *
 * @returns Field value in `[0, 1]`.
 */
export function evalEcoField(
	field: EcoField,
	tier: EcoTier,
	wall: EcoWall,
	x: number,
	y: number
): number {
	const { site, volume } = tier;
	const rise = shareOf(volume.bottomY + y, [site.bottomY, site.topY]);
	const { origin, u } = wall.scope;
	const [worldX, worldZ] = [origin[0] + u[0] * x, origin[2] + u[2] * x];
	switch (field) {
		case 'up':
			return rise;
		case 'down':
			return 1 - rise;
		case 'east':
			return shareOf(worldX, site.east);
		case 'west':
			return 1 - shareOf(worldX, site.east);
		case 'sun': {
			const exposure = shareOf(worldX * site.sun[0] + worldZ * site.sun[1], site.sunward);
			return SUN_SHARE * smoothstep(exposure) + (1 - SUN_SHARE) * rise;
		}
		case 'wave':
			return perimeterWave(tier, wall, x, WAVE_LENGTH, rise * WAVE_RISE);
	}
}

/**
 * Scales `value` by a field: the factor runs from `1 - gradient` where the field is `0` to
 * `1 + gradient` where it is `1`.
 */
export function applyGradient(
	value: number,
	gradient: number,
	field: number,
	[min, max]: Extent = [0, 1]
): number {
	return clamp(value * (1 + gradient * (2 * field - 1)), min, max);
}

/**
 * Sine wave in `[0, 1]` along the perimeter. A whole number of waves of about `length` meters
 * closes around the ring, so the contour meets itself at every corner.
 *
 * @param turn - Phase shift in full waves, for example per storey.
 */
export function perimeterWave(
	{ perimeter }: EcoTier,
	{ arc }: EcoWall,
	x: number,
	length: number,
	turn = 0
): number {
	const waves = Math.max(1, Math.round(perimeter / length));
	return 0.5 + 0.5 * Math.sin(Math.PI * 2 * ((waves * (arc + x)) / perimeter + turn));
}

/** Position of `value` within an extent, clamped to `[0, 1]`. */
function shareOf(value: number, [min, max]: Extent): number {
	return clamp((value - min) / (max - min), 0, 1);
}

function smoothstep(t: number): number {
	return t * t * (3 - 2 * t);
}
