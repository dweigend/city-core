/** Arching roof grasses with golden seed heads: 18 folded blades per tussock (A5, A8, A9). */

import {
	attribute,
	cos,
	float,
	instanceIndex,
	mix,
	positionGeometry,
	sin,
	smoothstep,
	varying,
	vec3,
	vec4
} from 'three/tsl';
import {
	DoubleSide,
	Float32BufferAttribute,
	InstancedBufferGeometry,
	type MeshToonNodeMaterial,
	type Node
} from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import {
	applyGouache,
	createGouacheMaterial,
	ink,
	viewNormal
} from '../../craft/gouache-shading.ts';
import { seasonalFoliage } from '../../craft/seasonal-foliage.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';
import { cantileverOffset } from './cantilever.ts';

const SEGMENTS = 6;
/** Blade rings from the heart outward. Radius and arch are shares of the tussock radius. */
const RINGS = [
	{ blades: 5, radius: 0.14, arch: 0.42, length: 0.88, spread: 0.18 },
	{ blades: 6, radius: 0.34, arch: 0.72, length: 0.78, spread: 0.22 },
	{ blades: 7, radius: 0.56, arch: 1, length: 0.62, spread: 0.24 }
] as const;
const SEED_HEAD = ink(0xe2b45c);
const COOL_BASE = vec3(0.62, 0.74, 0.78);

/**
 * One tussock. `position` holds `(side in [-1, 1], share of the height, heading)`, attribute `blade`
 * holds `(root radius, arch, length)`.
 */
export function createTussockGeometry(): InstancedBufferGeometry {
	const blades = RINGS.flatMap(({ blades: count, radius, arch, length, spread }, ring) =>
		Array.from({ length: count }, (_, i) => ({
			heading: ((i + ring * 0.37) / count) * Math.PI * 2,
			shape: [radius, arch, length + (((ring * 5 + i) * 0.37) % 1) * spread]
		}))
	);
	const positions: number[] = [];
	const shapes: number[] = [];
	const indices: number[] = [];
	for (const [blade, { heading, shape }] of blades.entries()) {
		for (let i = 0; i < (SEGMENTS + 1) * 3; i++) {
			positions.push((i % 3) - 1, Math.floor(i / 3) / SEGMENTS, heading);
			shapes.push(...shape);
		}
		indices.push(...bladeIndices(blade * (SEGMENTS + 1) * 3));
	}
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('blade', new Float32BufferAttribute(shapes, 3));
	geometry.setIndex(indices);
	return geometry;
}

/** Material of all tussocks. `motion` holds one row per tussock. The caller disposes it. */
export function createGrassMaterial(
	tussocks: InstanceRows,
	motion: InstanceRows,
	{ craft, season, growth, bladeWidth }: FloraUniforms
): MeshToonNodeMaterial {
	const root = tussocks.read(instanceIndex).toVar();
	const { position, normal } = bladeSurface(root, tussocks.read(instanceIndex, 1).toVar(), {
		bend: motion.read(instanceIndex).toVar(),
		growth: growth.decks,
		bladeWidth
	});
	const tone = sin(root.x.mul(7.1).add(root.z.mul(3.7)))
		.mul(0.5)
		.add(0.5)
		.toVar();
	const species = float(SPECIES_CATALOG.dachgras.index);
	const leaf = seasonalFoliage(season, { species, evergreen: float(1), tone, at: root.xyz });
	const paint = varying(vec4(leaf.color, positionGeometry.y));
	const along = paint.w;
	const ripeness = season.dayOfYear.smoothstep(130, 220).mul(0.65).add(0.2);
	const cooled = paint.rgb.mul(mix(COOL_BASE, vec3(1), along));
	const pigment = mix(cooled, SEED_HEAD, smoothstep(0.62, 0.9, along).mul(ripeness));
	const material = createGouacheMaterial(craft, { side: DoubleSide });
	material.positionNode = position;
	material.normalNode = viewNormal(normal);
	applyGouache(material, craft, { pigment, crown: along.mul(0.75).add(0.15) }, { hatch: 0 });
	return material;
}

interface BladeDrive {
	readonly bend: Node<'vec4'>;
	readonly growth: Node<'float'>;
	readonly bladeWidth: Node<'float'>;
}

/** Blade that rises from the heart, arches outward and rides on the bend of its tussock. */
function bladeSurface(
	root: Node<'vec4'>,
	form: Node<'vec4'>,
	{ bend, growth, bladeWidth }: BladeDrive
): Record<'position' | 'normal', Node<'vec3'>> {
	const blade = attribute<'vec3'>('blade', 'vec3');
	const { x: side, y: along } = positionGeometry;
	const grown = smoothstep(form.w, form.w.add(0.55), growth).toVar();
	const height = root.w.mul(blade.z).mul(grown).toVar();
	const radius = form.x.mul(grown).toVar();
	const heading = positionGeometry.z.add(form.y).toVar();
	const radial = vec3(cos(heading), 0, sin(heading)).toVar();
	const tangent = vec3(sin(heading), 0, cos(heading).negate()).toVar();
	const taper = smoothstep(0, 0.18, along).mul(along.pow(1.45).oneMinus()).max(0.08);
	const halfWidth = bladeWidth.mul(taper).toVar();
	const fold = side.abs().oneMinus().mul(halfWidth).mul(0.45);
	const reach = blade.x.mul(radius).add(blade.y.mul(radius).mul(along.pow(1.65)));
	const droop = blade.y.mul(height).mul(0.24).mul(along.pow(2.4));
	return {
		position: root.xyz
			.add(radial.mul(reach.add(fold)))
			.add(vec3(0, along.mul(height).sub(droop), 0))
			.add(tangent.mul(side.mul(halfWidth)))
			.add(cantileverOffset(bend.xy, along, height)),
		normal: radial
			.mul(0.55)
			.add(vec3(0, 0.65, 0))
			.add(tangent.mul(side.mul(0.52)))
			.sub(vec3(bend.x, 0, bend.y).mul(along.mul(0.9)))
	};
}

/** Two folded halves per segment. */
function bladeIndices(first: number): number[] {
	return Array.from({ length: SEGMENTS * 2 }, (_, i) => {
		const corner = first + Math.floor(i / 2) * 3 + (i % 2);
		return [corner, corner + 1, corner + 3, corner + 1, corner + 4, corner + 3];
	}).flat();
}
