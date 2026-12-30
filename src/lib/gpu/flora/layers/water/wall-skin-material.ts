/** Damp stone and moss film that multiply the masonry below, whatever its material is (A5, A8). */

import {
	abs,
	attribute,
	Fn,
	float,
	floor,
	fract,
	mix,
	mod,
	mx_noise_float,
	rangeFogFactor,
	reference,
	select,
	smoothstep,
	varying,
	vec2,
	vec3,
	vec4
} from 'three/tsl';
import {
	DoubleSide,
	Fog,
	MeshBasicNodeMaterial,
	MultiplyBlending,
	type Node,
	type NodeBuilder,
	type Scene,
	type TextureNode
} from 'three/webgpu';
import { ink } from '../../craft/gouache-shading.ts';
import { pixelWidth } from '../../craft/motif-ink.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';

type Scalar = Node<'float'>;
type Tint = Node<'vec3'>;

/** Stone length and course height in meters. */
const COURSE = vec2(0.6, 0.275);
const JOINT = 0.016;
/** Tints are factors, so white keeps the wall as it is. */
const UNTOUCHED = vec3(1);
const DAMP = ink(0xf1e6d2);
const SOAKED = ink(0xcdb99a);
const MORTAR = ink(0xbfa98a);
const MOSS = ink(0xc3cf8c);
const MOSS_DEEP = ink(0x9db268);
const PEN = ink(0x3a3347);

/** Material for `createWallSkinGeometry`. `fields` samples its atlas. The caller disposes it. */
export function createWallSkinMaterial(
	fields: TextureNode<'vec4'>,
	{ craft, moss }: FloraUniforms
): MeshBasicNodeMaterial {
	const material = new MeshBasicNodeMaterial({
		blending: MultiplyBlending,
		premultipliedAlpha: true,
		transparent: true,
		forceSinglePass: true,
		depthWrite: false,
		side: DoubleSide,
		polygonOffset: true,
		polygonOffsetFactor: -1,
		polygonOffsetUnits: -1
	});
	// Fog paint would tint the factors, so they fade to white instead.
	material.fog = false;
	const place = varying(attribute<'vec3'>('place', 'vec3'));
	const field = fields.sample(varying(attribute<'vec2'>('field', 'vec2'))).toVar();
	const pen = mix(UNTOUCHED, PEN, craft.moebius);
	const tint = select(place.z.greaterThan(0.5), pen, wetStone(field, place.xy, moss));
	material.outputNode = vec4(mix(tint, UNTOUCHED, fogShare()), 1);
	return material;
}

/** Share of the stage fog in front of a fragment, zero on a stage without fog. */
const fogShare = Fn((_inputs: [], builder: NodeBuilder) => {
	// The type declarations of three.js leave out the scene of the builder.
	const { fog } = (builder as NodeBuilder & { scene: Scene }).scene;
	if (!(fog instanceof Fog)) return float(0);
	return rangeFogFactor(reference('near', 'float', fog), reference('far', 'float', fog));
});

/** Threads of runoff with a drying rim, soaked joints and moss on top. */
function wetStone(field: Node<'vec4'>, at: Node<'vec2'>, moss: Scalar): Tint {
	const drip = mx_noise_float(vec2(at.x.mul(3.6), at.y.mul(0.22)));
	const thread = mx_noise_float(vec2(at.x.mul(13), at.y.mul(0.4)));
	const load = field.r.mul(0.5).add(field.g.mul(0.42));
	const wetness = load.mul(drip.mul(0.75).add(thread.mul(0.28)).add(1)).toVar();
	const wash = smoothstep(0.46, 0.54, wetness).toVar();
	const run = smoothstep(0.72, 0.78, wetness);
	const rim = smoothstep(0, 0.03, abs(wetness.sub(0.5))).oneMinus();
	const joints = courseJoints(at).mul(wash.mul(0.7).add(0.12)).toVar();
	const damp = mix(UNTOUCHED, DAMP, wash).mul(mix(UNTOUCHED, SOAKED, run.mul(0.8)));
	const stone = damp.mul(mix(UNTOUCHED, MORTAR, joints.max(rim.mul(0.25))));
	const film = mossFilm(field, { at, joints, moss }).toVar();
	return mix(stone, mix(MOSS, MOSS_DEEP, film.smoothstep(0.55, 1)), film);
}

/** Moss starts in damp joints and near the ground, and avoids the sun. */
function mossFilm(
	field: Node<'vec4'>,
	{ at, joints, moss }: { at: Node<'vec2'>; joints: Scalar; moss: Scalar }
): Scalar {
	const patch = mx_noise_float(at.mul(1.7))
		.mul(0.26)
		.add(mx_noise_float(at.mul(6.5)).mul(0.12));
	const foot = at.y.smoothstep(0.1, 1.6).oneMinus().mul(0.12);
	const shade = field.r.add(patch).add(foot).sub(field.b.mul(0.3));
	const damp = shade.add(joints.mul(0.08)).toVar();
	const edge = mix(float(0.62), float(0.4), moss);
	return smoothstep(edge, edge.add(0.09), damp)
		.mul(0.62)
		.add(damp.smoothstep(0.62, 0.74).mul(0.3))
		.mul(moss.smoothstep(0, 0.35));
}

/** Mortar joints in running bond that fade out before they alias. */
function courseJoints(at: Node<'vec2'>): Scalar {
	const row = floor(at.y.div(COURSE.y));
	const cell = fract(vec2(at.x.div(COURSE.x).add(mod(row, 2).mul(0.5)), at.y.div(COURSE.y)));
	const gap = cell.min(cell.oneMinus()).mul(COURSE);
	const width = pixelWidth(at).toVar();
	const line = smoothstep(JOINT / 2, width.add(JOINT / 2), gap.x.min(gap.y)).oneMinus();
	return line.mul(smoothstep(JOINT, JOINT * 3.5, width).oneMinus());
}
