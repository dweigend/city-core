/** Wood and whorled leaves of the multi-stem roof shrubs (A5, A8). */

import { cos, float, instanceIndex, mix, select, sin, smoothstep, vec3 } from 'three/tsl';
import type { MeshToonNodeMaterial } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import { leafNumber } from '../../craft/leaf-silhouette.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import { createLeafMaterial, GOLDEN_ANGLE, leafTone, orientLeaf } from '../leaf-material.ts';
import { createWoodMaterial, tubeShare, WOOD } from '../wood-material.ts';
import { type ShrubRows, sampleShrub } from './shrub-sample.ts';

/** Leaves per stem in the leaf template. */
export const SHRUB_LEAVES = 9;

/** Tapered stems on a tube template. The caller disposes the material. */
export function createShrubStemMaterial(
	rows: ShrubRows,
	{ craft, growth }: FloraUniforms
): MeshToonNodeMaterial {
	const share = tubeShare();
	const frame = sampleShrub(rows, growth.decks, instanceIndex, share);
	const isBorn = select(frame.localGrowth.greaterThan(0.01), float(1), float(0));
	const radius = frame.radius.mul(frame.localGrowth.sqrt()).mul(isBorn);
	const pigment = mix(WOOD.shrub, WOOD.vine, share.mul(share).mul(0.8)).toVarying();
	return createWoodMaterial(craft, { ...frame, radius }, pigment);
}

/** Leaves on the upper wood. The caller disposes the material. */
export function createShrubLeafMaterial(
	rows: ShrubRows,
	uniforms: FloraUniforms
): MeshToonNodeMaterial {
	const leaf = leafNumber();
	const share = mix(float(0.24), float(0.99), leaf.add(0.5).div(SHRUB_LEAVES)).toVar();
	const frame = sampleShrub(rows, uniforms.growth.decks, instanceIndex, share);
	const stem = instanceIndex.toFloat();
	const tone = leafTone(leaf, stem.mul(0.137).fract());
	const spin = leaf.mul(GOLDEN_ANGLE).add(stem.mul(1.13)).toVar();
	const radial = frame.side
		.mul(cos(spin))
		.add(frame.out.mul(sin(spin)))
		.toVar();
	const isOut = smoothstep(share.mul(0.75), share.mul(0.75).add(0.2), frame.localGrowth);
	const isBare = frame.depth.lessThan(0.5).and(share.lessThan(0.55));
	const axis = radial
		.mul(0.8)
		.add(frame.dir.mul(0.5))
		.add(vec3(0, 0.15, 0));
	const site = {
		...orientLeaf(axis, vec3(0, 1, 0).add(radial.mul(0.3))),
		petiole: frame.pos,
		size: uniforms.leafSize
			.mul(tone.mul(0.45).add(0.75))
			.mul(isOut)
			.mul(select(isBare, float(0), float(0.92))),
		species: float(SPECIES_CATALOG.dachstrauch.index),
		tone,
		crown: share.mul(0.5).add(tone.mul(0.4)).add(0.08)
	};
	return createLeafMaterial(site, uniforms);
}
