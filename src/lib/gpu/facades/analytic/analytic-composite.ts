/** Joins the low-resolution analytic pass with the main scene through a depth-aware upsample. */

import {
	cameraFar,
	cameraNear,
	Discard,
	Fn,
	float,
	If,
	ivec2,
	perspectiveDepthToViewZ,
	property,
	screenUV,
	textureLoad,
	textureSize,
	vec2,
	vec4
} from 'three/tsl';
import { MeshBasicNodeMaterial, type Node, type Texture } from 'three/webgpu';
import type { Pair, Record4, Scalar } from './analytic-inputs.ts';

/** Relative view depth at which a neighbor keeps half of its weight. */
const DEPTH_TOLERANCE = 0.012;
const CORNERS = [
	[0, 0],
	[1, 0],
	[0, 1],
	[1, 1]
] as const;

/** Color and depth attachments of the analytic pass. */
interface AnalyticTargets {
	readonly color: Texture;
	readonly depth: Texture;
}

/**
 * Creates the material of the hull in the main pass. Four texels blend bilinearly while they belong
 * to the surface under the nearest one, and the blended depth joins the depth test of the scene.
 */
export function createCompositeMaterial(targets: AnalyticTargets): MeshBasicNodeMaterial {
	const material = new MeshBasicNodeMaterial({ name: 'analytic-composite', allowOverride: false });
	const radiance = property('vec3', 'analyticRadiance');
	material.fog = false;
	// The depth node runs first and leaves the color for the output.
	material.depthNode = Fn(() => {
		const { surface, coverage } = upsample(targets);
		If(coverage.lessThan(0.5), () => void Discard());
		radiance.assign(surface.rgb);
		return surface.a;
	})();
	material.colorNode = radiance;
	return material;
}

/** Radiance with depth in `a`, and the bilinear share of the texels that hold a surface. */
function upsample({ color, depth }: AnalyticTargets): { surface: Record4; coverage: Scalar } {
	const size = vec2(textureSize(textureLoad(color)) as unknown as Node<'uvec2'>);
	const texel = screenUV.mul(size).sub(0.5).toVar();
	const first = texel.floor().toVar();
	const blend = texel.sub(first).toVar();
	const place = (corner: Pair) => ivec2(first.add(corner).clamp(vec2(0), size.sub(1)));
	const depthAt = (corner: Pair) => textureLoad(depth, place(corner)).x;
	const viewDepth = (value: Scalar) => perspectiveDepthToViewZ(value, cameraNear, cameraFar);
	const nearest = depthAt(blend.round()).toVar();
	const reference = viewDepth(nearest).toVar();
	const sum = vec4(0).toVar();
	const weight = float(0).toVar();
	const coverage = float(0).toVar();
	for (const [x, y] of CORNERS) {
		const corner = vec2(x, y);
		const sample = depthAt(corner).toVar();
		const across = x === 1 ? blend.x : blend.x.oneMinus();
		const upward = y === 1 ? blend.y : blend.y.oneMinus();
		const share = sample.lessThan(1).toFloat().mul(across).mul(upward).toVar();
		const gap = viewDepth(sample).div(reference).sub(1).div(DEPTH_TOLERANCE);
		const similar = gap.mul(gap).add(1).reciprocal();
		const accepted = share.mul(nearest.lessThan(1).select(similar, 1)).toVar();
		sum.addAssign(vec4(textureLoad(color, place(corner)).rgb, sample).mul(accepted));
		weight.addAssign(accepted);
		coverage.addAssign(share);
	}
	return { surface: sum.div(weight.max(1e-5)), coverage };
}
