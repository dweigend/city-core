/** TSL masonry, stone trim and roofing albedo of the historic facade, driven by live uniforms. */

import * as tsl from 'three/tsl';
import { Color, type Node } from 'three/webgpu';

const { float, floor, fract, fwidth, max, min, mix, positionWorld, smoothstep, uv, vec2 } = tsl;
type Scalar = Node<'float'>;
type Tone = Node<'vec3'>;

/** Metric wall coordinates shared by masonry, tiles and authored finishes. */
export const plane = vec2(uv().x, positionWorld.y);
/** Wall coordinates turned by 45 degrees for slate diamonds. */
const diagonal = vec2(plane.x.add(plane.y), plane.x.sub(plane.y)).mul(Math.SQRT1_2);

/** Force derivatives into uniform control flow before the fragment branches by role. */
export function pixelWidths() {
	return {
		wall: max(fwidth(plane.x), fwidth(plane.y)).toVar(),
		slate: max(fwidth(diagonal.x), fwidth(diagonal.y)).toVar(),
		cell: max(fwidth(uv().x), fwidth(uv().y)).clamp(0.008, 0.22).toVar()
	};
}

/** Albedo of every masonry role plus the base `tone` shared with distant cells. */
export type MasonryTones = ReturnType<typeof masonry>;

/** Unit size (length, height) and joint width in meters of every bond. */
const BRICK = { size: vec2(0.25, 0.076), joint: 0.006 };
const ASHLAR = { size: vec2(0.92, 0.44), joint: 0.004 };
const RUSTIC = { size: vec2(0.7, 0.34), joint: 0.01 };
const SLATE = { size: vec2(0.3, 0.3), joint: 0.012 };
const TILE = { size: vec2(0.24, 0.17), joint: 0.01 };
/** Vertical pitch of polychrome brick banding in meters. */
const BAND_PITCH = 0.62;

/** An authored sRGB hex as a linear color node. */
export function rgb(hex: number): Tone {
	const { r, g, b } = new Color(hex);
	return tsl.vec3(r, g, b);
}

/** Random value in [0, 1) per integer step of `seed`; negative seeds keep distinct values. */
export function signedHash(seed: Scalar): Scalar {
	// WGSL clamps negative floats to 0u, while i32 to u32 keeps the bits.
	return tsl.hash(floor(seed).toInt());
}

/**
 * Wall, trim, quoin, plinth and spandrel albedo along the plaster → ashlar → brick axis.
 *
 * @param warmth - Live tint bias in [0, 1].
 * @param banding - Live quoin and rustication strength in [0, 1].
 * @param pixel - Metric pixel width along the wall.
 * @returns Linear albedo per role.
 */
export function masonry(warmth: Scalar, banding: Scalar, pixel: Scalar) {
	const brickness = smoothstep(0.44, 0.6, warmth);
	const ashlarness = smoothstep(0.1, 0.3, warmth).oneMinus();
	let tone = mix(rgb(0xe4ddcb), rgb(0xe8d6b2), smoothstep(0.12, 0.32, warmth));
	tone = mix(tone, rgb(0xd3ad75), smoothstep(0.42, 0.6, warmth));
	tone = mix(tone, rgb(0xc26846), smoothstep(0.62, 0.78, warmth));
	tone = mix(tone, rgb(0x99412f), smoothstep(0.84, 1, warmth));
	const brick = joints(plane, BRICK, pixel);
	const ashlar = joints(plane, ASHLAR, pixel);
	const bricked = (base: Tone): Tone =>
		mix(rgb(0xd9d1c1), base.mul(brick.tint.mul(0.2).add(1)), mix(1, brick.face, brickness));
	const noise = tsl.mx_noise_float(positionWorld.mul(7)).mul(0.035);
	const grain = noise.mul(brickness.oneMinus()).add(1);
	const stripe = fract(positionWorld.y.div(BAND_PITCH));
	const band = smoothstep(0, 0.02, stripe).mul(smoothstep(0.26, 0.24, stripe));
	const hewn = mix(1, mix(0.9, 1, ashlar.face), ashlarness);
	const polychrome = band.mul(smoothstep(0.72, 1, banding)).mul(brickness);
	const trim = mix(rgb(0xefe9dc), rgb(0xdfc189), smoothstep(0.35, 0.9, warmth));
	const plinth = mix(rgb(0xa49f95), rgb(0x7c8188), brickness);
	return {
		tone,
		wall: mix(bricked(tone).mul(hewn).mul(grain), rgb(0xeee4cd), polychrome),
		trim: trim.mul(mix(0.94, 1, ashlar.face)),
		accent: bricked(mix(trim.mul(0.93), rgb(0x8c3a29), brickness)),
		plinth: jointed(plinth, joints(plane, RUSTIC, pixel), 0.78, 0.12),
		spandrel: mix(tone.mul(0.6), rgb(0x6e3226), brickness.mul(0.5))
	};
}

/**
 * Slate diamonds blending into terracotta tiles on warm pitched gables.
 *
 * @returns Roof albedo and the terracotta weight used for its roughness.
 */
export function roofing(
	warmth: Scalar,
	banding: Scalar,
	gable: Scalar,
	pixels: ReturnType<typeof pixelWidths>
) {
	const warmGable = smoothstep(0.5, 0.75, gable).mul(smoothstep(0.4, 0.65, warmth));
	const terra = warmGable.mul(smoothstep(0.6, 0.9, banding).oneMinus());
	const slate = jointed(rgb(0x4c5560), joints(diagonal, SLATE, pixels.slate), 0.62, 0.18);
	const tile = jointed(rgb(0xa64a2f), joints(plane, TILE, pixels.wall), 0.66, 0.3);
	return { roof: mix(slate, tile, terra), terra };
}

/** Darkens the joints of a bond to `shade` and varies its units by `spread`. */
function jointed(base: Tone, bond: ReturnType<typeof joints>, shade: number, spread: number): Tone {
	return base.mul(mix(shade, 1, bond.face)).mul(bond.tint.mul(spread).add(1));
}

/** Running-bond joints faded with distance: `face` is 1 on a unit and 0 in a joint. */
function joints(coord: Node<'vec2'>, { size, joint }: typeof BRICK, pixel: Scalar) {
	const row = floor(coord.y.div(size.y));
	const shifted = coord.x.div(size.x).add(row.mul(0.5));
	const fx = fract(shifted);
	const fy = fract(coord.y.div(size.y));
	const gap = min(min(fx, fx.oneMinus()).mul(size.x), min(fy, fy.oneMinus()).mul(size.y));
	const edge = smoothstep(float(joint).sub(pixel), float(joint).add(pixel), gap);
	const fade = smoothstep(size.y.mul(0.2), size.y.mul(0.55), pixel).oneMinus();
	const tint = signedHash(floor(shifted).mul(7.13).add(row.mul(91.7)).add(311)).sub(0.5);
	return { face: mix(1, edge, fade), tint: tint.mul(fade) };
}
