/** Grown, burnt, fired and pressed surfaces of the eco-hardware (B5). */

import { Fn, float, If, mix, mx_noise_float, smoothstep, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { ink } from '../../craft/gouache-shading.ts';
import { FINISH } from './eco-paints.ts';

type Scalar = Node<'float'>;
type Pigment = Node<'vec3'>;

/** Fragment inputs of a pattern. Pixel sizes are taken before branching, as WGSL requires. */
export interface EcoSpot {
	/** Linear RGB body color. */
	readonly base: Pigment;
	/** World position in meters. */
	readonly at: Node<'vec3'>;
	/** Meters along grown material. */
	readonly run: Scalar;
	/** `1` where centimeter detail still resolves. */
	readonly near: Scalar;
	/** Vertical share of the surface normal. */
	readonly up: Scalar;
	/** Weight of the solarpunk look, which enriches several materials. */
	readonly solarpunk: Scalar;
}

const VERDIGRIS = ink(0x6fb3a0);
const ASH = ink(0x9a9288);
const FIBER = ink(0xfff6e2);
const CULM_NODE = ink(0x8a6a35);
const PERLITE = ink(0xc9b48c);

const patterns: Readonly<
	Record<Exclude<keyof typeof FINISH, 'plain'>, (spot: EcoSpot) => Pigment>
> = {
	strata,
	char,
	patina,
	bamboo,
	mycelium,
	gravel,
	soil,
	glaze,
	plant
};

/** Runs only the pattern that `finish` names. */
export function ecoPigment(finish: Scalar, spot: EcoSpot): Pigment {
	return Fn(() => {
		const paint = spot.base.toVar();
		for (const [name, pattern] of Object.entries(patterns)) {
			If(finish.equal(FINISH[name as keyof typeof patterns]), () => {
				paint.assign(pattern(spot));
			});
		}
		return paint;
	})();
}

/** Printed or rammed layers: fine grooves over broad, slightly wavy bands. */
function strata({ base, at, near, solarpunk }: EcoSpot): Pigment {
	const wave = mx_noise_float(vec2(at.x.add(at.z).mul(1.3), at.y.mul(2))).mul(0.012);
	const layer = at.y.add(wave).toVar();
	const groove = layer.mul(34).fract().sub(0.5).abs().smoothstep(0.34, 0.48).mul(near);
	const band = mx_noise_float(vec2(layer.mul(14), 3))
		.mul(0.5)
		.add(0.5)
		.smoothstep(0.35, 0.65);
	const depth = mix(float(0.35), float(0.67), solarpunk);
	return base
		.mul(mix(vec3(1.06, 1.04, 1), vec3(0.93, 0.8, 0.7), band.mul(depth)))
		.mul(groove.mul(0.2).oneMinus());
}

/** Alligator skin of burnt cedar: dark scales with ash-grey cracks across the grain. */
function char({ base, at, run, near }: EcoSpot): Pigment {
	const grain = vec2(run.mul(9), at.x.add(at.y).add(at.z).mul(26));
	const crack = mx_noise_float(grain).abs().smoothstep(0.02, 0.13).oneMinus();
	return mix(base, ASH, crack.mul(near.mul(0.5).add(0.14)));
}

/** Warm copper that turns green on top and where rain runs. */
function patina({ base, at, up, solarpunk }: EcoSpot): Pigment {
	const run = mx_noise_float(vec3(at.x.mul(7), at.y.mul(2.2), at.z.mul(7)));
	const age = up.mul(0.3).add(run).add(solarpunk.mul(0.35)).add(0.08);
	return mix(base, VERDIGRIS, smoothstep(0.1, 0.32, age).mul(0.85));
}

/** Culms with pale rings above dark nodes every 30 cm. */
function bamboo({ base, at, run, solarpunk }: EcoSpot): Pigment {
	const culm = at.x.add(at.z).mul(0.7).floor().mul(0.37);
	const cell = run.div(0.3).add(culm).fract().toVar();
	const node = cell.smoothstep(0, 0.07).oneMinus();
	const sheen = cell.smoothstep(0.1, 1).mul(0.24).add(0.94);
	return mix(base.mul(sheen).mul(solarpunk.mul(0.18).add(1)), CULM_NODE, node.mul(0.8));
}

/** Fibrous growth with fine pores. */
function mycelium({ base, at, near }: EcoSpot): Pigment {
	const fiber = mx_noise_float(at.mul(vec3(16, 11, 16)))
		.abs()
		.smoothstep(0, 0.12)
		.oneMinus();
	const pore = mx_noise_float(at.mul(62)).smoothstep(0.36, 0.5).mul(near);
	return mix(base, FIBER, fiber.mul(0.4)).mul(pore.mul(0.45).oneMinus());
}

function gravel({ base, at, near }: EcoSpot): Pigment {
	const stone = mx_noise_float(at.xz.mul(19)).toVar();
	const gap = stone.abs().smoothstep(0, 0.09).oneMinus().mul(near);
	return base.mul(stone.mul(0.32).add(0.98)).mul(gap.mul(0.42).oneMinus());
}

/** Dark biochar compost with pale perlite and bark. */
function soil({ base, at, near }: EcoSpot): Pigment {
	const crumb = mx_noise_float(at.xz.mul(9)).mul(0.3).add(1);
	const fleck = mx_noise_float(at.xz.mul(38)).smoothstep(0.42, 0.5).mul(near);
	return mix(base.mul(crumb), PERLITE, fleck.mul(0.75));
}

/** Glaze that pools toward the lower edge and breaks open at the rim. */
function glaze({ base, at, up }: EcoSpot): Pigment {
	const flow = mx_noise_float(vec2(at.x.add(at.z).mul(11), at.y.mul(2.4)));
	const pooled = up.negate().add(flow.mul(0.7)).smoothstep(-0.1, 0.5);
	return base.mul(mix(vec3(1.08, 1.06, 1.02), vec3(0.72, 0.8, 0.84), pooled));
}

function plant({ base, at }: EcoSpot): Pigment {
	return base.mul(mx_noise_float(at.mul(5)).mul(0.3).add(1.04));
}
