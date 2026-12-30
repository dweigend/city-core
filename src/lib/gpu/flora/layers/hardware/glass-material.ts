/** Translucent draw of the hardware: living algae culture and solar cells in glass (A8, B5). */

import {
	attribute,
	cameraPosition,
	float,
	hash,
	mix,
	mx_noise_float,
	normalWorld,
	positionWorld,
	select,
	smoothstep,
	time,
	varying,
	vec2,
	vec3,
	vertexColor
} from 'three/tsl';
import { DoubleSide, type MeshToonNodeMaterial, type Node } from 'three/webgpu';
import type { CraftUniforms } from '../../craft/craft-style.ts';
import { createGouacheMaterial, ink } from '../../craft/gouache-shading.ts';
import { pixelWidth } from '../../craft/motif-ink.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import { GLASS } from './eco-paints.ts';

type Scalar = Node<'float'>;

/** Color, own light and opacity of one glass type. */
interface GlassPaint {
	readonly pigment: Node<'vec3'>;
	readonly glow: Node<'vec3'>;
	readonly opacity: Scalar;
}

/** Width of one solar cell in meters. */
const CELL = 0.17;
const SKY = ink(0xbfe3dc);

/** Material for glass parts from `mergeEcoParts`. The caller disposes it. */
export function createGlassMaterial({ craft, algae }: FloraUniforms): MeshToonNodeMaterial {
	const material = createGouacheMaterial(craft, {
		transparent: true,
		forceSinglePass: true,
		depthWrite: false,
		side: DoubleSide
	});
	const traits = varying(attribute<'vec3'>('craft', 'vec3').xy);
	const isSolar = traits.x.greaterThan(GLASS.solar - 0.5);
	const toEye = cameraPosition.sub(positionWorld).normalize();
	const rim = normalWorld.dot(toEye).abs().oneMinus().toVar();
	const culture = cultureGlass(rim, traits.y, algae, craft);
	const solar = solarGlass(rim);
	material.colorNode = select(isSolar, solar.pigment, culture.pigment);
	material.emissiveNode = select(isSolar, solar.glow, culture.glow);
	material.opacityNode = select(isSolar, solar.opacity, culture.opacity);
	material.outputNode = craft.output({ contour: rim.smoothstep(0.86, 0.95), hatch: 0.2 });
	return material;
}

/** Emerald medium, paler where light passes the rim, with threads of rising gas bubbles. */
function cultureGlass(
	rim: Scalar,
	run: Scalar,
	activity: Scalar,
	{ solarpunk }: CraftUniforms
): GlassPaint {
	const flow = time.mul(activity).toVar();
	const drift = vec3(positionWorld.x.mul(5), positionWorld.y.sub(flow.mul(0.12)).mul(1.7), run);
	const swirl = mx_noise_float(drift).add(0.5).clamp();
	const body = vertexColor().rgb;
	const light = body.mul(vec3(1.5, 1.15, 0.8));
	const medium = mix(light, body.mul(vec3(0.3, 0.66, 0.62)), swirl).toVar();
	const beads = bubbles(run, flow).max(bubbles(run.add(3.7), flow.mul(1.35)));
	const pale = beads.mul(0.75).add(rim.pow(3).mul(0.55)).min(1);
	const strength = mix(float(0.26), float(0.6), solarpunk).mul(activity);
	return {
		pigment: mix(medium, vec3(0.86, 1, 0.8), pale),
		glow: mix(medium, body.mul(1.4), 0.5).mul(strength),
		opacity: rim.mul(0.24).add(0.72)
	};
}

/** Round beads in lanes around the tube; each lane rises at its own height offset. */
function bubbles(run: Scalar, flow: Scalar): Scalar {
	const around = normalWorld.x.clamp(-1, 1).asin().mul(2.6);
	const at = vec2(around, run.sub(flow.mul(0.4)).mul(7)).toVar();
	const lane = at.x.floor();
	const offset = hash(lane.add(run.mul(0.08).floor().mul(7)).add(40)).mul(9);
	const height = at.y.add(offset).toVar();
	const random = hash(lane.mul(13).add(height.floor()).add(700)).toVar();
	const spot = vec2(at.x.fract().sub(0.5), height.fract().sub(random.mul(0.5).add(0.25)));
	const radius = random.mul(0.16).add(0.04).toVar();
	return smoothstep(radius.mul(0.7), radius, spot.mul(vec2(0.7, 1)).length()).oneMinus();
}

/** Dark teal cells with fine silver fingers and clear seams between them. */
function solarGlass(rim: Scalar): GlassPaint {
	const at = positionWorld.xz.div(CELL).toVar();
	const cell = at.fract();
	const near = smoothstep(0.15, 0.5, pixelWidth(at)).oneMinus().toVar();
	const edge = cell.sub(0.5).abs();
	const seam = edge.x.max(edge.y).smoothstep(0.43, 0.46).mul(near).toVar();
	const finger = cell.x.mul(5).fract().sub(0.5).abs().smoothstep(0.42, 0.48).mul(near).mul(0.3);
	const body = vertexColor().rgb.mul(mx_noise_float(at.floor().mul(3.7)).mul(0.35).add(1));
	const sheen = seam.mul(0.7).add(finger).add(rim.pow(3).mul(0.4)).min(1);
	return {
		pigment: mix(body, SKY, sheen),
		glow: body.mul(0.16),
		opacity: mix(float(0.84), float(0.42), seam)
	};
}
