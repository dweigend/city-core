/** TSL masonry, stone trim and roofing albedo of the historic facade, driven by live uniforms. */

import {
	float,
	floor,
	fract,
	fwidth,
	hash,
	max,
	min,
	mix,
	mx_noise_float,
	positionWorld,
	smoothstep,
	uv,
	vec2,
	vec3
} from 'three/tsl';
import { Color, type Node } from 'three/webgpu';

type Scalar = Node<'float'>;
type Tone = Node<'vec3'>;

/** Albedo of every masonry role plus the base tone shared with distant cells. */
export interface MasonryTones {
	readonly tone: Tone;
	readonly wall: Tone;
	readonly trim: Tone;
	readonly accent: Tone;
	readonly plinth: Tone;
	readonly spandrel: Tone;
}

/** Brick course in meters (length, height) and its mortar joint. */
const BRICK = { size: vec2(0.25, 0.076), joint: 0.006 };
/** Dressed ashlar block and joint in meters. */
const ASHLAR = { size: vec2(0.92, 0.44), joint: 0.004 };
/** Rusticated plinth block and joint in meters. */
const RUSTIC = { size: vec2(0.7, 0.34), joint: 0.01 };
/** Slate diamond and roof tile courses in meters. */
const SLATE = { size: vec2(0.3, 0.3), joint: 0.012 };
const TILE = { size: vec2(0.24, 0.17), joint: 0.01 };
/** Vertical pitch of polychrome brick banding in meters. */
const BAND_PITCH = 0.62;

/** An authored sRGB hex as a linear color node. */
export function rgb(hex: number): Tone {
	const { r, g, b } = new Color(hex);
	return vec3(r, g, b);
}

/**
 * Wall, trim, quoin, plinth and spandrel albedo along the plaster → ashlar → brick axis.
 *
 * @param warmth - Live tint bias in [0, 1].
 * @param banding - Live quoin and rustication strength in [0, 1].
 * @returns Linear albedo per role.
 */
export function masonry(warmth: Scalar, banding: Scalar): MasonryTones {
	const plane = vec2(uv().x, positionWorld.y);
	const brickness = smoothstep(0.44, 0.6, warmth);
	const ashlarness = smoothstep(0.1, 0.3, warmth).oneMinus();
	let tone = mix(rgb(0xe4ddcb), rgb(0xe8d6b2), smoothstep(0.12, 0.32, warmth));
	tone = mix(tone, rgb(0xd3ad75), smoothstep(0.42, 0.6, warmth));
	tone = mix(tone, rgb(0xc26846), smoothstep(0.62, 0.78, warmth));
	tone = mix(tone, rgb(0x99412f), smoothstep(0.84, 1, warmth));
	const brick = joints(plane, BRICK);
	const ashlar = joints(plane, ASHLAR);
	const bricked = (base: Tone): Tone =>
		mix(rgb(0xd9d1c1), base.mul(brick.tint.mul(0.2).add(1)), mix(1, brick.face, brickness));
	const grain = mx_noise_float(positionWorld.mul(7)).mul(0.035).mul(brickness.oneMinus()).add(1);
	const stripe = fract(positionWorld.y.div(BAND_PITCH));
	const band = smoothstep(0, 0.02, stripe).mul(smoothstep(0.26, 0.24, stripe));
	const dressed = bricked(tone)
		.mul(mix(1, mix(0.9, 1, ashlar.face), ashlarness))
		.mul(grain);
	const polychrome = band.mul(smoothstep(0.72, 1, banding)).mul(brickness);
	const trimTone = mix(rgb(0xefe9dc), rgb(0xdfc189), smoothstep(0.35, 0.9, warmth));
	const rustic = joints(plane, RUSTIC);
	return {
		tone,
		wall: mix(dressed, rgb(0xeee4cd), polychrome),
		trim: trimTone.mul(mix(0.94, 1, ashlar.face)),
		accent: bricked(mix(trimTone.mul(0.93), rgb(0x8c3a29), brickness)),
		plinth: mix(rgb(0xa49f95), rgb(0x7c8188), brickness)
			.mul(mix(0.78, 1, rustic.face))
			.mul(rustic.tint.mul(0.12).add(1)),
		spandrel: mix(tone.mul(0.6), rgb(0x6e3226), brickness.mul(0.5))
	};
}

/**
 * Slate diamonds blending into terracotta tiles on warm pitched gables.
 *
 * @returns Roof albedo and the terracotta weight used for its roughness.
 */
export function roofing(warmth: Scalar, banding: Scalar, gable: Scalar) {
	const along = uv().x;
	const height = positionWorld.y;
	const terra = smoothstep(0.5, 0.75, gable)
		.mul(smoothstep(0.4, 0.65, warmth))
		.mul(smoothstep(0.6, 0.9, banding).oneMinus());
	const diagonal = vec2(along.add(height), along.sub(height)).mul(Math.SQRT1_2);
	const diamond = joints(diagonal, SLATE);
	const slate = rgb(0x4c5560)
		.mul(mix(0.62, 1, diamond.face))
		.mul(diamond.tint.mul(0.18).add(1));
	const tiles = joints(vec2(along, height), TILE);
	const tile = rgb(0xa64a2f)
		.mul(mix(0.66, 1, tiles.face))
		.mul(tiles.tint.mul(0.3).add(1));
	return { roof: mix(slate, tile, terra), terra };
}

/** Running-bond joints faded with distance: `face` is 1 on a unit and 0 in a joint. */
function joints(coord: Node<'vec2'>, course: { size: Node<'vec2'>; joint: number }) {
	const { size, joint } = course;
	const row = floor(coord.y.div(size.y));
	const shifted = coord.x.div(size.x).add(row.mul(0.5));
	const fx = fract(shifted);
	const fy = fract(coord.y.div(size.y));
	const gap = min(min(fx, fx.oneMinus()).mul(size.x), min(fy, fy.oneMinus()).mul(size.y));
	const pixel = max(fwidth(coord.x), fwidth(coord.y));
	const edge = smoothstep(float(joint).sub(pixel), float(joint).add(pixel), gap);
	const fade = smoothstep(size.y.mul(0.2), size.y.mul(0.55), pixel).oneMinus();
	const tint = hash(floor(shifted).mul(7.13).add(row.mul(91.7)).add(311)).sub(0.5);
	return { face: mix(1, edge, fade), tint: tint.mul(fade) };
}
