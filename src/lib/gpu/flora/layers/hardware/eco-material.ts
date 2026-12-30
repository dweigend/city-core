/** Opaque material of all hardware: one draw whose `craft` attribute picks the surface (A5, A8). */

import {
	attribute,
	mix,
	normalWorld,
	positionGeometry,
	positionWorld,
	smoothstep,
	varying,
	vec2,
	vertexColor
} from 'three/tsl';
import { DoubleSide, type MeshToonNodeMaterial } from 'three/webgpu';
import { applyGouache, createGouacheMaterial } from '../../craft/gouache-shading.ts';
import { pixelWidth } from '../../craft/motif-ink.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import { ecoPigment } from './eco-patterns.ts';

/** Material for solid parts from `mergeEcoParts`. The caller disposes it. */
export function createEcoMaterial({ craft, growth }: FloraUniforms): MeshToonNodeMaterial {
	const material = createGouacheMaterial(craft, { side: DoubleSide });
	const traits = attribute<'vec3'>('craft', 'vec3');
	// Plants in pockets and bowls grow with the roofs.
	const wither = traits.z.mul(growth.decks.oneMinus());
	material.positionNode = mix(positionGeometry, attribute<'vec3'>('anchor', 'vec3'), wither);
	const pattern = varying(traits.xy).toVar();
	const detail = pixelWidth(positionWorld.xz.add(positionWorld.y));
	const pigment = ecoPigment(pattern.x.round(), {
		base: vertexColor().rgb,
		at: positionWorld,
		run: pattern.y,
		near: smoothstep(0.008, 0.03, detail).oneMinus(),
		up: normalWorld.y,
		solarpunk: craft.solarpunk
	});
	const brush = vec2(positionWorld.x.add(positionWorld.z).mul(8), positionWorld.y.mul(1.1));
	const crown = normalWorld.y.mul(0.16).add(0.58);
	applyGouache(material, craft, { pigment, crown, brush }, { hatch: 0.8 });
	return material;
}
