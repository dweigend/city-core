/** Filtered Eco facade patterns. UV derivatives are captured before any per-fragment branches. */

import * as tsl from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MaterialRole } from '../../sim/grammars/index.ts';
import { isCode, isRole, meta } from './facade-shading.ts';

const { color, float, mix, sin, smoothstep, uv, vec2, vec3 } = tsl;
type Float = Node<'float'>;
type Vec2 = Node<'vec2'>;
type Vec3 = Node<'vec3'>;
type Pixel = ReturnType<typeof pixelSize>;

/** Perforated sheet ends below the first bio-bubble fill code in merged meshes. */
export const meshPanel = phase(0.83, 0.87).and(
	isRole(MaterialRole.metal).or(isRole(MaterialRole.accent))
);

/** Inclusive range of organ codes in the material metadata. */
export function phase(low: number, high: number): Node<'bool'> {
	return meta.z.greaterThanEqual(low).and(meta.z.lessThanEqual(high));
}

/** Signed gradients preserve diagonal orientation for basketry and triangular bubble ribs. */
export function pixelSize(): { u: Vec2; v: Vec2; width: Vec2 } {
	const horizontal = tsl.dFdx(uv()).toVar();
	const vertical = tsl.dFdy(uv()).toVar();
	return {
		u: vec2(horizontal.x, vertical.x),
		v: vec2(horizontal.y, vertical.y),
		width: horizontal.abs().add(vertical.abs())
	};
}

/** Staggered sheet perforations with a polished rim and dark recess. */
export function perforation({ width }: Pixel): { color: Vec3; roughness: Float } {
	const repeat = vec2(9, 18 / Math.sqrt(3));
	const grid = uv().mul(repeat);
	const stagger = grid.y.floor().mul(0.5).fract();
	const delta = vec2(grid.x.add(stagger), grid.y).fract().sub(0.5);
	const radius = delta.mul(vec2(1, Math.sqrt(3) / 2)).length();
	const size = width.mul(repeat);
	const span = size.x.max(size.y);
	const blur = span.mul(0.5).max(0.001);
	const fade = smoothstep(0.22, 0.85, span);
	const hole = mix(band(radius, 0.27, blur), float(0.27), fade);
	const rim = band(radius.sub(0.31).abs(), 0.04, blur).mul(fade.oneMinus());
	const sheet = meta.y.lessThan(0.5).select(color(0xa6b6bb), color(0xffbf32));
	return {
		color: mix(sheet, color(0x171d20), hole).add(rim.mul(0.32)),
		roughness: rim.mul(-0.26).add(0.4)
	};
}

/** Split cane alternates over and under the crossing strip at each diagonal cell. */
export function basketry(tone: Float, { u, v }: Pixel): Vec3 {
	const { x, y } = uv();
	const strips = vec2(x.add(y), x.sub(y)).mul(6);
	const width = footprint(u.add(v))
		.max(footprint(u.sub(v)))
		.mul(6)
		.max(0.001);
	const parity = strips.floor().dot(vec2(0.5)).fract().mul(2);
	const offset = strips.fract().sub(0.5).abs();
	const seam = band(mix(offset.x, offset.y, parity), 0.44, width.mul(0.5));
	const along = mix(offset.y, offset.x, parity);
	const arch = along.mul(along).mul(-1.1).add(1.08);
	const relief = seam.mul(0.6).add(0.4).mul(arch).add(parity.mul(0.16));
	const reed = mix(color(0x99572b), color(0xf4ca85), tone);
	return reed.mul(mix(relief, float(1), smoothstep(0.16, 0.72, width)));
}

/** Geodesic chamber with a horizontal liquid surface in normalized sphere height. */
export function bubbleSurface(
	pixel: Pixel,
	culture: Vec3,
	glow: Float,
	clay: Node<'bool'>
): {
	color: Vec3;
	emission: Vec3;
	opacity: Float;
} {
	const level = uv().y.sub(density());
	const blur = pixel.width.y.mul(0.5).max(0.001);
	const wet = smoothstep(blur.negate(), blur, level).oneMinus();
	const rim = band(level.abs(), 0.013, blur);
	const wire = lattice(pixel);
	const liquid = mix(culture, color(0x00b46b), 0.45);
	const body = mix(color(0xcbe3df), liquid, wet);
	const ribs = mix(color(0xf7ffff), liquid.mul(0.54), wet);
	const film = mix(body, ribs, wire).add(color(0xbeffd6).mul(rim.mul(0.72)));
	const model = vec3(wet.mul(-0.15).add(0.65).add(wire.mul(0.13)).add(rim.mul(0.09)));
	const emission = liquid.mul(wet.mul(glow)).add(color(0x91ffc2).mul(rim.mul(0.38)));
	return {
		color: clay.select(model, film),
		emission: clay.select(vec3(0), emission),
		opacity: clay.select(float(1), wet.mul(0.43).add(0.49).max(wire).max(rim))
	};
}

/** Solar cells resolve to their average gap coverage at a distance. */
export function photovoltaic(facing: Float, { width }: Pixel): Vec3 {
	const cell = 0.32;
	const edge = uv().div(cell).fract().sub(0.5).abs();
	const blur = width.x.add(width.y).div(cell).max(0.001);
	const gap = smoothstep(
		float(0.47).sub(blur.mul(0.5)),
		float(0.47).add(blur.mul(0.5)),
		edge.x.max(edge.y)
	);
	const lines = mix(gap, float(0.1), smoothstep(0.08, 0.46, blur));
	const panel = mix(color(0x126269), color(0x19254e), facing);
	return mix(panel, color(0x91a7b2), lines.mul(0.65));
}

/** Straight lumber with fine rings that fade beyond their pixel resolution. */
export function lumber(tone: Float, width: Float): Vec3 {
	const fibers = tsl.mx_noise_float(uv().mul(vec2(9, 0.48)));
	const rings = sin(uv().x.mul(94).add(fibers.mul(5)));
	const fade = smoothstep(0.015, 0.085, width).oneMinus();
	const grain = fibers.mul(0.18).add(rings.mul(fade).mul(0.09)).add(1);
	return mix(color(0x996039), color(0xe4b76f), tone).mul(grain);
}

/** Kiln variation for ceramic parts and fired walls. */
export function fired(tone: Float): Vec3 {
	const kiln = tsl.mx_noise_float(tsl.positionLocal.mul(3)).mul(0.18).add(meta.y);
	return mix(color(0x97402a), color(0xe08b52), kiln.add(tone).mul(0.5).saturate());
}

/** Stratified rammed earth or lightly textured plaster. */
export function masonry(finish: Float, tone: Float): Vec3 {
	const earth = isCode(finish, 2);
	const height = tsl.positionLocal.y.add(tsl.mx_noise_float(uv().mul(0.65)).mul(0.09));
	const lift = tsl.hash(height.mul(4).floor().add(1000)).sub(0.5);
	const sediment = sin(height.mul(14)).mul(0.12).add(lift.mul(0.24));
	const strata = sediment.mul(earth.select(float(1), float(0.24))).add(1);
	const sand = mix(color(0xa26241), color(0xd6a976), tone);
	const plaster = mix(color(0xc9d1c9), color(0xeee0bf), tone);
	return earth.select(sand, plaster).mul(strata);
}

/** Moss patches on exposed planter soil. */
export function soil(): Vec3 {
	const moss = tsl.mx_noise_float(tsl.positionLocal.mul(5)).add(meta.y);
	return mix(color(0x513729), color(0x77973d), smoothstep(0.22, 0.76, moss));
}

/** Algae density and rising bubbles shared by reactors and geodesic chambers. */
export function culture(facing: Float): Vec3 {
	const liquid = mix(color(0x91ec45), color(0x056338), density());
	const flow = uv()
		.mul(vec2(18, 12))
		.add(vec2(0, meta.y.mul(31).sub(tsl.time.mul(1.4))));
	const bubbles = smoothstep(0.45, 0.72, tsl.mx_noise_float(flow));
	return liquid.mul(facing.pow(3).mul(0.82).add(0.48)).add(color(0xcaffac).mul(bubbles.mul(0.5)));
}

function density(): Float {
	return meta.z.sub(0.88).div(0.12).saturate();
}

function footprint(gradient: Vec2): Float {
	return gradient.x.abs().add(gradient.y.abs());
}

function band(distance: Float, radius: number, blur: Float): Float {
	const edge = float(radius);
	return smoothstep(edge.sub(blur), edge.add(blur), distance).oneMinus().mul(edge.div(blur).min(1));
}

function lattice({ u, v }: Pixel): Float {
	// Equilateral ribs on the unwrapped surface of a 1.6 m chamber.
	const edge = 0.32;
	const scale = 1.6 / (edge * Math.sqrt(3) * 0.5);
	const x = uv().x.div(edge);
	const y = uv().y.mul(scale);
	const horizontal = u.div(edge);
	const vertical = v.mul(scale);
	return strut(y, vertical)
		.max(strut(x.add(y.mul(0.5)), horizontal.add(vertical.mul(0.5))))
		.max(strut(x.sub(y.mul(0.5)), horizontal.sub(vertical.mul(0.5))));
}

function strut(axis: Float, gradient: Vec2): Float {
	const width = footprint(gradient).max(0.001);
	const distance = axis.add(0.5).fract().sub(0.5).abs();
	return mix(band(distance, 0.033, width.mul(0.5)), float(0.066), smoothstep(0.2, 0.8, width));
}
