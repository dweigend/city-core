/**
 * Smooth deterministic 3x3 Gaussian hardware-PCF shadow filter: 36 effective bilinear taps and no
 * per-pixel stochastic grain (T2).
 */

import { add, Fn, float, int, texture, vec2 } from 'three/tsl';
import type { DepthTexture, DirectionalLight, DirectionalLightShadow, Node } from 'three/webgpu';

type FilterableShadow = DirectionalLightShadow & { filterNode?: unknown };

const SHADOW_RADIUS = 1.6;

const KERNEL: readonly (readonly [dx: number, dy: number, weight: number])[] = [
	[-1, -1, 1 / 16],
	[0, -1, 2 / 16],
	[1, -1, 1 / 16],
	[-1, 0, 2 / 16],
	[0, 0, 4 / 16],
	[1, 0, 2 / 16],
	[-1, 1, 1 / 16],
	[0, 1, 2 / 16],
	[1, 1, 1 / 16]
];

/** Deterministic 3x3 Gaussian hardware-PCF filter replacing Three's noisy 5-tap IGN default. */
export const smoothPcfShadowFilter = Fn((inputs: Readonly<Record<string, unknown>>) => {
	const depthTexture = inputs.depthTexture as DepthTexture;
	const shadowCoord = inputs.shadowCoord as Node<'vec3'>;
	const shadow = inputs.shadow as DirectionalLightShadow;
	const depthLayer = inputs.depthLayer as number | undefined;
	const texel = vec2(shadow.radius / shadow.mapSize.x, shadow.radius / shadow.mapSize.y);
	let sum: Node<'float'> = float(0);
	for (const [dx, dy, weight] of KERNEL) {
		const uv = shadowCoord.xy.add(vec2(dx, dy).mul(texel));
		let sample = texture(depthTexture, uv);
		if (depthTexture.isArrayTexture && depthLayer !== undefined) {
			sample = sample.depth(int(depthLayer));
		}
		const tap = sample.compare(shadowCoord.z) as unknown as Node<'float'>;
		sum = add(sum, tap.mul(weight));
	}
	return sum;
});

/** Attaches the smooth deterministic 3x3 hardware-PCF filter and calibrated radius to `sun`. */
export function attachSmoothShadow(sun: DirectionalLight): void {
	sun.shadow.radius = SHADOW_RADIUS;
	(sun.shadow as FilterableShadow).filterNode = smoothPcfShadowFilter;
}
