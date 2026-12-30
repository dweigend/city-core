/** Wall climbers of four species in one stem and one leaf draw (A5, A8). */

import {
	attribute,
	float,
	instanceIndex,
	max,
	mix,
	select,
	sin,
	smoothstep,
	time,
	vec3
} from 'three/tsl';
import { InstancedBufferAttribute } from 'three/webgpu';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import {
	CLIMB_META_STRIDE,
	CLIMB_NODES,
	type ClimbPlan
} from '../../../../sim/flora/growers/climbing/climb-types.ts';
import { createLeafGeometry, leafNumber } from '../../craft/leaf-silhouette.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import { type FloraContext, type FloraLayer, INSTANCE_BUDGET } from '../flora-layer.ts';
import { InstanceRows } from '../instance-rows.ts';
import { InstancedDraw, pointBounds } from '../instanced-draw.ts';
import {
	createLeafMaterial,
	type LeafSite,
	leafSide,
	leafTone,
	orientLeaf
} from '../leaf-material.ts';
import { createTubeGeometry, createWoodMaterial, tubeShare, WOOD } from '../wood-material.ts';
import { sampleVine, type VineRows } from './vine-sample.ts';

const LEAVES = 21;

/** Owns the vine buffers and two draws. */
export class ClimbingLayer implements FloraLayer {
	/** Buffers that climbing blossoms read. */
	readonly rows: VineRows;
	private readonly stems: InstancedDraw;
	private readonly leaves: InstancedDraw;
	private plan?: ClimbPlan;

	/** Attaches two empty draws. */
	constructor({ group, uniforms, isWebGpu }: FloraContext) {
		const rows = {
			meta: new InstanceRows(CLIMB_META_STRIDE / 4, isWebGpu),
			nodes: new InstanceRows(CLIMB_NODES, isWebGpu)
		};
		this.rows = rows;
		this.stems = new InstancedDraw(group, {
			name: 'flora-climbing-stems',
			template: () => createTubeGeometry(20, 4),
			material: stemMaterial(rows, uniforms),
			order: 2
		});
		this.leaves = new InstancedDraw(group, {
			name: 'flora-climbing-leaves',
			template: () => speciesTemplate(),
			material: createLeafMaterial(leafSite(rows, uniforms), uniforms),
			order: 2,
			castShadow: true
		});
	}

	/** Uploads new vines and the species of each one. */
	sync({ climbing }: FloraPlan): void {
		if (climbing === this.plan) return;
		const count = Math.min(climbing.strandCount, INSTANCE_BUDGET.climbing);
		this.rows.meta.replace(count, climbing.meta);
		this.rows.nodes.replace(count, climbing.nodes);
		const nodes = { stride: 4, margin: 0.5 };
		const bounds = pointBounds(climbing.nodes, count * CLIMB_NODES, nodes);
		this.stems.fill(count, bounds);
		this.leaves.fill(count, bounds, {
			aSpecies: speciesAttribute(climbing.species.subarray(0, count))
		});
		this.plan = climbing;
	}

	/** Releases draws and buffers. Repeated calls are harmless. */
	dispose(): void {
		this.stems.dispose();
		this.leaves.dispose();
		this.rows.meta.dispose();
		this.rows.nodes.dispose();
	}
}

/** `SPECIES_CATALOG` index per instance, never empty. */
export function speciesAttribute(species: ArrayLike<number>): InstancedBufferAttribute {
	return new InstancedBufferAttribute(Float32Array.from(species.length > 0 ? species : [0]), 1);
}

function speciesTemplate() {
	const geometry = createLeafGeometry(LEAVES);
	geometry.setAttribute('aSpecies', speciesAttribute([]));
	return geometry;
}

function stemMaterial(rows: VineRows, uniforms: FloraUniforms) {
	const share = tubeShare();
	const frame = sampleVine(rows, uniforms, instanceIndex, share);
	const taper = max(frame.depth.mul(0.26).oneMinus(), 0.42).mul(mix(float(1), float(0.24), share));
	const isBorn = select(frame.localGrowth.greaterThan(0.005), float(1), float(0));
	const radius = taper.mul(frame.localGrowth.sqrt()).mul(isBorn).mul(0.014);
	const pigment = mix(WOOD.vine, WOOD.shoot, share.mul(share).mul(0.8)).toVarying();
	const out = frame.side.cross(frame.dir).normalize().toVar();
	return createWoodMaterial(uniforms.craft, { ...frame, out, radius }, pigment);
}

/** Shingled leaves that hang over the wall and unfurl as the vine passes them. */
function leafSite(rows: VineRows, uniforms: FloraUniforms): LeafSite {
	const { leafSize, windStrength } = uniforms;
	const leaf = leafNumber();
	const share = leaf.add(0.5).div(LEAVES);
	const frame = sampleVine(rows, uniforms, instanceIndex, share);
	const { wallNormal } = frame;
	const tone = leafTone(leaf, frame.phase);
	const isOut = smoothstep(share.mul(0.8), share.mul(0.8).add(0.16), frame.localGrowth);
	const flutter = sin(time.mul(2.1).add(tone.mul(25)))
		.mul(windStrength)
		.mul(0.1);
	const across = leafSide(leaf).mul(0.75).add(tone.mul(0.7).sub(0.35));
	const axis = frame.side
		.mul(across)
		.add(frame.dir.mul(0.22))
		.add(wallNormal.mul(flutter.add(0.34)))
		.add(vec3(0, -0.42, 0));
	const taper = mix(1.12, 0.62, share).mul(frame.depth.mul(0.1).oneMinus());
	return {
		...orientLeaf(axis, wallNormal.add(vec3(0, 0.35, 0))),
		petiole: frame.pos.add(wallNormal.mul(0.02)),
		size: leafSize.mul(1.16).mul(taper).mul(tone.mul(0.5).add(0.72)).mul(isOut),
		species: attribute<'float'>('aSpecies', 'float'),
		tone,
		crown: frame.relief.mul(0.45).add(tone.mul(0.5)).add(0.08)
	};
}
