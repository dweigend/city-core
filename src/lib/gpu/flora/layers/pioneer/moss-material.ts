/** Velvet moss: merged bulbs painted onto a low dome, with rust-red spore capsules (A8, B5). */

import {
	attribute,
	float,
	mix,
	positionGeometry,
	rotate,
	select,
	smoothstep,
	step,
	varying,
	vec2,
	vec3
} from 'three/tsl';
import type { MeshToonNodeMaterial, Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import {
	applyGouache,
	createGouacheMaterial,
	ink,
	viewNormal
} from '../../craft/gouache-shading.ts';
import { motifMask, printMotif } from '../../craft/motif-ink.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';
import { pioneerNodes } from './pioneer-site.ts';

type Scalar = Node<'float'>;

const { pigments } = SPECIES_CATALOG.polstermoos;
const STALK = ink(0x9c4a26);
/** Bulbs `(x, y, radius)` in the unit disc whose upper envelope forms the cushion. */
const BULBS = [
	[0, 0.04, 0.62],
	[0.54, 0.14, 0.44],
	[-0.52, 0.2, 0.46],
	[0.2, -0.52, 0.44],
	[-0.34, -0.46, 0.4],
	[0.12, 0.62, 0.36]
] as const;
/** Length of a spore stalk and width of one stipple cell in meters. */
const SETA_LENGTH = 0.075;
const STIPPLE = 0.017;

/** Material of all mosses. The caller disposes it. */
export function createMossMaterial(
	rows: InstanceRows,
	{ craft, growth }: FloraUniforms
): MeshToonNodeMaterial {
	const { root, second, third, life, maturity } = pioneerNodes(rows, growth.pioneers);
	const [axisU, axisW] = [second.xyz, third.xyz];
	const axisV = axisW.cross(axisU).toVar();
	const radii = vec2(second.w, third.w);
	const spin = life.w.mul(Math.PI * 2);
	const seta = attribute<'vec4'>('seta', 'vec4');
	const pad = vec3(rotate(positionGeometry.xy, spin).mul(radii), positionGeometry.z.mul(root.w));
	// Two of three pads fruit; the capsules keep their size however far a carpet stretches.
	const isFruiting = step(life.w.mul(7).fract(), 0.66);
	const local = pad.add(seta.xyz.mul(SETA_LENGTH).mul(isFruiting)).mul(maturity);
	const material = createGouacheMaterial(craft);
	material.positionNode = root.xyz
		.add(axisU.mul(local.x))
		.add(axisV.mul(local.y))
		.add(axisW.mul(local.z));
	const relief = bulbEnvelope(positionGeometry.xy).normal;
	const slope = rotate(relief.xy, spin).div(radii);
	const velvet = axisU
		.mul(slope.x)
		.add(axisV.mul(slope.y))
		.add(axisW.mul(relief.z.div(root.w)));
	material.normalNode = viewNormal(select(seta.w.greaterThan(0.01), axisW, velvet));
	const disc = varying(positionGeometry.xy);
	const share = varying(seta.w);
	const isSeta = share.greaterThan(0.01);
	const { height } = bulbEnvelope(disc);
	material.maskNode = isSeta.or(height.greaterThan(0.03));
	const stipple = motifMask('seeds', disc.mul(varying(radii)).div(STIPPLE));
	const cushion = printMotif(cushionInk(varying(life), height), stipple, craft);
	const capsule = mix(STALK, ink(pigments.fruitHex), smoothstep(0.5, 0.8, share));
	applyGouache(material, craft, {
		pigment: select(isSeta, capsule, cushion),
		crown: select(isSeta, float(0.75), smoothstep(0.02, 0.6, height))
	});
	return material;
}

/** Height and normal of the highest bulb at a disc position. */
function bulbEnvelope(at: Node<'vec2'>): { height: Scalar; normal: Node<'vec3'> } {
	let height: Scalar = float(0);
	let normal: Node<'vec3'> = vec3(0, 0, 1);
	for (const [x, y, radius] of BULBS) {
		const offset = at.sub(vec2(x, y)).div(radius).toVar();
		const rise = offset.dot(offset).oneMinus().max(0).sqrt().toVar();
		const isHigher = rise.mul(radius).greaterThan(height);
		normal = select(isHigher, vec3(offset, rise.max(0.05)), normal).toVar();
		height = select(isHigher, rise.mul(radius), height).toVar();
	}
	return { height, normal };
}

/** Deep damp green in the creases, chartreuse toward the light. */
function cushionInk(life: Node<'vec4'>, height: Scalar): Node<'vec3'> {
	const { x: moisture, y: light, w: phase } = life;
	const damp = mix(ink(pigments.summerHex), ink(pigments.winterHex), moisture.mul(0.75));
	const tip = mix(damp, ink(pigments.springHex), light.mul(0.45).add(phase.mul(0.25)).add(0.3));
	return mix(damp.mul(0.72), tip, smoothstep(0.05, 0.55, height));
}
