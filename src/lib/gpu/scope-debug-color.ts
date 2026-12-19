/** Debug colors and alternating shades for unstyled envelope scopes (slot-0 fallback). */

import { Color } from 'three/webgpu';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import { hashSeed } from '../sim/seeded-random.ts';

const scratchColor = new Color();

/** Returns a stable label-hash RGB debug color in `[0, 1]^3` (unstyled slot-0 fallback). */
export function resolveHashRgb(label: string): readonly [number, number, number] {
	const hash = hashSeed(17, 'ScopeColor', label);
	const hue = (hash % 360) / 360;
	const saturation = 0.24 + ((hash >>> 9) % 14) / 100;
	const lightness = 0.5 + ((hash >>> 16) % 12) / 100;
	scratchColor.setHSL(hue, saturation, lightness);
	return [scratchColor.r, scratchColor.g, scratchColor.b];
}

/** Alternating floor/bay brightness factor so neighboring scopes read apart. */
export function resolveShade(scope: Scope): number {
	const { bay, floor } = scope.context;
	if (bay === undefined && floor === undefined) return 1;
	return ((bay ?? 0) + (floor ?? 0)) % 2 === 0 ? 1.035 : 0.965;
}
