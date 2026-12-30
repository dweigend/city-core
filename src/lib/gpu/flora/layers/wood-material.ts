/** Painted wooden tubes that vines, shrubs and trees share. The shader bends and tapers them. */

import { cos, float, positionGeometry, sin } from 'three/tsl';
import {
	Float32BufferAttribute,
	InstancedBufferGeometry,
	type MeshToonNodeMaterial,
	type Node
} from 'three/webgpu';
import type { CraftUniforms } from '../craft/craft-style.ts';
import { applyGouache, createGouacheMaterial, ink, viewNormal } from '../craft/gouache-shading.ts';

/** Inks of old wood and young shoots, linear RGB. */
export const WOOD = {
	vine: ink(0x7b6248),
	shoot: ink(0x8a9a52),
	shrub: ink(0x6d5743),
	bark: ink(0x75594a),
	twig: ink(0x8f7458),
	paperBark: ink(0xf2ebdc),
	lenticel: ink(0x3b3230)
} as const;

/** Cross section of a tube at the current vertex. */
export interface TubeSection {
	/** Axis point in world meters. */
	readonly pos: Node<'vec3'>;
	/** Unit axes across the tube. */
	readonly side: Node<'vec3'>;
	readonly out: Node<'vec3'>;
	/** Radius in meters. */
	readonly radius: Node<'float'>;
}

/** Unit tube. `position` holds `(share around, share along, 0)`, not coordinates. */
export function createTubeGeometry(rings: number, sides: number): InstancedBufferGeometry {
	const row = sides + 1;
	const positions = Array.from({ length: (rings + 1) * row }, (_, i) => [
		(i % row) / sides,
		Math.floor(i / row) / rings,
		0
	]);
	const indices = Array.from({ length: rings * sides }, (_, i) => {
		const corner = Math.floor(i / sides) * row + (i % sides);
		const above = corner + row;
		return [corner, above, corner + 1, corner + 1, above, above + 1];
	});
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions.flat(), 3));
	geometry.setIndex(indices.flat());
	return geometry;
}

/** Share of the current vertex along its tube in [0, 1]. */
export function tubeShare(): Node<'float'> {
	return positionGeometry.y;
}

/** Material that wraps a `createTubeGeometry` tube around `section`. The caller disposes it. */
export function createWoodMaterial(
	craft: CraftUniforms,
	{ pos, side, out, radius }: TubeSection,
	pigment: Node<'vec3'>
): MeshToonNodeMaterial {
	const angle = positionGeometry.x.mul(Math.PI * 2);
	const normal = side
		.mul(cos(angle))
		.add(out.mul(sin(angle)))
		.normalize()
		.toVar();
	const material = createGouacheMaterial(craft);
	material.positionNode = pos.add(normal.mul(radius));
	material.normalNode = viewNormal(normal);
	applyGouache(material, craft, { pigment, crown: float(0.55) }, { isRound: true, hatch: 0.5 });
	return material;
}
