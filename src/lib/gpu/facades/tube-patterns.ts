/** Filtered metric relief and wear for Tube. Derivatives are taken before surface dispatch. */

import {
	cameraViewMatrix,
	float,
	If,
	mix,
	normalViewGeometry,
	normalWorldGeometry,
	positionLocal,
	smoothstep,
	uv,
	vec2,
	vec3,
	vec4
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { TUBE_SURFACE as Surface } from '../../sim/grammars/tube/index.ts';
import { type createChannelMaterial, isCode, meta, write } from './facade-shading.ts';

type Scalar = Node<'float'>;
type Pixel = Node<'vec2'>;
/** Physical channels assigned by one surface branch. */
export type TubeChannels = ReturnType<typeof createChannelMaterial>['channels'];

/** Match a material subtype independently of the stream it arrived in. */
export function surface(value: (typeof Surface)[keyof typeof Surface]): Node<'bool'> {
	return isCode(meta.y, value);
}

/** Fade periodic relief before its pitch drops below two pixels. */
export function wave(axis: Scalar, pixel: Scalar, pitch: number): Scalar {
	const phase = axis.mul((2 * Math.PI) / pitch);
	return phase.sin().mul(smoothstep(0.18, 0.5, pixel.div(pitch)).oneMinus());
}

/** Preserve average seam coverage where individual edges become unresolved. */
export function seam(axis: Scalar, pixel: Scalar, pitch: number, radius: number): Scalar {
	const cycle = axis.div(pitch);
	const distance = cycle.sub(cycle.round()).abs().mul(pitch);
	return mix(
		disc(distance, pixel, radius),
		float((2 * radius) / pitch),
		smoothstep(0.3, 1, pixel.div(pitch))
	);
}

/** Perturb flutes, folded sheets and stainless rings in the upright tangent frame. */
export function sheetNormal(pixel: Pixel): Node<'vec3'> {
	const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
	const normal = normalViewGeometry;
	const tangent = up.cross(normal);
	const ripple = wave(uv().x, pixel.x, 0.125).mul(0.12);
	const fold = wave(uv().x, pixel.x, 0.24).mul(0.36);
	const ring = wave(uv().y, pixel.y, 0.145).mul(0.12);
	const along = surface(Surface.fluted).select(
		ripple,
		surface(Surface.corrugated).select(fold, float(0))
	);
	const across = surface(Surface.stainless).select(ring, float(0));
	return normal.add(tangent.mul(along)).add(normal.cross(tangent).mul(across)).normalize();
}

/** Shade relief in meters, including weathering on low, sheltered and downward faces. */
export function relief(out: TubeChannels, pixel: Pixel, finish: Scalar): void {
	const { x, y } = uv();
	If(surface(Surface.concrete), () => {
		out.color.mulAssign(joints(pixel));
		write(out, { metalness: 0, roughness: 0.91 });
	})
		.ElseIf(surface(Surface.hardware).or(surface(Surface.frame)), () => bolts(out, pixel))
		.ElseIf(surface(Surface.stainless).or(surface(Surface.duct)), () => duct(out, pixel, finish))
		.ElseIf(surface(Surface.corrugated), () => {
			const ridge = wave(x.add(0.06), pixel.x, 0.24);
			out.color.mulAssign(joints(pixel).mul(ridge.mul(0.17).add(1)));
			out.roughness.subAssign(ridge.mul(0.09));
		})
		.ElseIf(surface(Surface.louver), () => {
			const lip = seam(y, pixel.y, 0.16, 0.016);
			out.color.mulAssign(wave(y, pixel.y, 0.16).mul(0.38).add(lip.mul(0.7)).add(0.6));
			out.roughness.assign(0.8);
		})
		.ElseIf(surface(Surface.grate), () => {
			const hole = uv().mul(8).fract().sub(0.5).length();
			const fade = smoothstep(0.025, 0.09, pixel.x.max(pixel.y));
			out.color.mulAssign(mix(smoothstep(0.2, 0.32, hole), float(0.77), fade));
			out.metalness.assign(0.53);
		});
	const ground = smoothstep(0, 21, positionLocal.y).oneMinus();
	const underside = normalWorldGeometry.y.negate().saturate();
	const grime = ground.mul(0.13).add(underside.mul(0.32)).add(meta.w.oneMinus().mul(0.22));
	out.color.mulAssign(grime.mul(finish).mul(0.3).oneMinus());
}

function disc(distance: Scalar, pixel: Scalar, radius: number) {
	const half = pixel.mul(0.5).max(0.0001);
	const edge = float(radius);
	const coverage = smoothstep(edge.sub(half), edge.add(half), distance).oneMinus();
	return coverage.mul(edge.div(half).min(1));
}

function joints(pixel: Pixel) {
	const split = seam(uv().x, pixel.x, 1.2, 0.012).max(seam(uv().y, pixel.y, 3, 0.018));
	return split.mul(0.29).oneMinus();
}

function bolts(out: TubeChannels, pixel: Pixel) {
	const hardware = surface(Surface.hardware);
	const pitch = hardware.select(vec2(0.14, 0.1), vec2(0.22, 0.48));
	const radius = uv().div(pitch).fract().sub(0.5).mul(pitch).length();
	const width = pixel.x.max(pixel.y);
	const fade = smoothstep(0.018, 0.068, width).oneMinus();
	const head = disc(radius, width, 0.014).mul(fade);
	const recess = disc(radius, width, 0.024).mul(fade);
	out.color.mulAssign(recess.mul(0.68).oneMinus());
	out.color.addAssign(head.mul(0.42));
	out.metalness.assign(hardware.select(float(0.62), float(0.18)).add(head.mul(0.26)));
	out.roughness.mulAssign(hardware.select(float(0.7), float(1)));
}

function duct(out: TubeChannels, pixel: Pixel, finish: Scalar) {
	const { x, y } = uv();
	const joint = seam(y, pixel.y, 2, 0.035);
	const lip = seam(y.add(0.04), pixel.y, 2, 0.012);
	const steel = surface(Surface.stainless);
	const rib = wave(y, pixel.y, 0.145).mul(0.14);
	const sheen = steel.select(rib, wave(x, pixel.x, 2.6).mul(0.055));
	const streak = wave(x.add(y.mul(0.016)), pixel.x, 0.72).mul(0.22);
	const oxide = streak
		.add(wave(x, pixel.x, 0.23).mul(0.1))
		.add(0.39)
		.mul(finish)
		.mul(0.3);
	out.color.mulAssign(lip.mul(0.21).sub(joint.mul(0.38)).add(1).mul(sheen.add(1)));
	out.color.mulAssign(vec3(1).sub(vec3(0.1, 0.23, 0.32).mul(oxide)));
	out.roughness.assign(out.roughness.mul(0.78).add(oxide.mul(0.27)));
	out.metalness.assign(steel.select(finish.mul(0.36).add(0.32), float(0.16)));
}
