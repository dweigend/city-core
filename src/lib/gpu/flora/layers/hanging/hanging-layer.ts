/** Wisteria curtains: simulated strands with stems and paired leaflets (A5, A8). */

import { float, instanceIndex, mix, smoothstep, vec3 } from 'three/tsl';
import type { WebGPURenderer } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import {
	HANGING_META_STRIDE,
	HANGING_NODES,
	type HangingPlan
} from '../../../../sim/flora/growers/hanging/hanging-types.ts';
import type { WindField } from '../../../../sim/flora/physics/wind-field.ts';
import { createLeafGeometry, leafNumber } from '../../craft/leaf-silhouette.ts';
import type { FloraLook, FloraUniforms } from '../../flora-uniforms.ts';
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
import { hasLeaves } from '../leaf-season.ts';
import { createTubeGeometry, createWoodMaterial, tubeShare, WOOD } from '../wood-material.ts';
import { CpuStrandMotion, GpuStrandMotion, type StrandMotion } from './strand-motion.ts';
import { type StrandRows, sampleStrand } from './strand-sample.ts';

const LEAVES = 24;
const SPECIES = SPECIES_CATALOG.blauregen.index;

/** Owns the strand buffers, their physics and two draws. */
export class HangingLayer implements FloraLayer {
	/** Buffers that hanging blossoms read. */
	readonly rows: StrandRows;
	private readonly stems: InstancedDraw;
	private readonly leaves: InstancedDraw;
	private readonly motion: StrandMotion;
	private plan?: HangingPlan;

	/** Attaches two empty draws. */
	constructor({ group, uniforms, isWebGpu }: FloraContext) {
		const rows = {
			meta: new InstanceRows(HANGING_META_STRIDE / 4, isWebGpu),
			nodes: new InstanceRows(HANGING_NODES, isWebGpu)
		};
		this.rows = rows;
		this.motion = isWebGpu ? new GpuStrandMotion(rows, uniforms) : new CpuStrandMotion(rows);
		this.stems = new InstancedDraw(group, {
			name: 'flora-hanging-stems',
			template: () => createTubeGeometry(18, 4),
			material: stemMaterial(rows, uniforms),
			order: 2
		});
		this.leaves = new InstancedDraw(group, {
			name: 'flora-hanging-leaves',
			template: () => createLeafGeometry(LEAVES),
			material: createLeafMaterial(leafSite(rows, uniforms), uniforms),
			order: 2,
			castShadow: true
		});
	}

	/** Uploads new strands in their rest pose. */
	sync({ hanging }: FloraPlan): void {
		if (hanging === this.plan) return;
		const count = Math.min(hanging.strandCount, INSTANCE_BUDGET.hanging);
		const [d0, d1, d2] = hanging.depthEnds;
		this.motion.reset({
			...hanging,
			strandCount: count,
			depthEnds: [Math.min(d0, count), Math.min(d1, count), Math.min(d2, count)]
		});
		const nodes = { stride: 4, margin: 0.4 };
		const bounds = pointBounds(this.rows.nodes.data, count * HANGING_NODES, nodes);
		this.stems.fill(count, bounds);
		this.leaves.fill(count, bounds);
		this.plan = hanging;
	}

	/** Advances the strand physics. */
	step(renderer: WebGPURenderer, seconds: number, wind: WindField): void {
		this.motion.step(renderer, seconds, wind);
	}

	/** Skips the leaves in winter. */
	track({ dayOfYear }: FloraLook): void {
		this.leaves.show(hasLeaves(SPECIES, dayOfYear) ? undefined : 0);
	}

	/** Releases draws, physics and buffers. Repeated calls are harmless. */
	dispose(): void {
		this.stems.dispose();
		this.leaves.dispose();
		this.motion.dispose();
		this.rows.meta.dispose();
		this.rows.nodes.dispose();
	}
}

/** Strands unfurl from the ledge downward. */
function stemMaterial(rows: StrandRows, { craft, growth }: FloraUniforms) {
	const share = tubeShare();
	const frame = sampleStrand(rows, instanceIndex, share.mul(growth.hanging));
	const radius = mix(float(0.015), float(0.004), share).mul(smoothstep(0, 0.1, growth.hanging));
	const pigment = mix(WOOD.vine, WOOD.shoot, share.mul(0.8)).toVarying();
	return createWoodMaterial(craft, { ...frame, radius }, pigment);
}

function leafSite(rows: StrandRows, { growth, leafSize }: FloraUniforms): LeafSite {
	const leaf = leafNumber();
	const share = leaf.add(0.5).div(LEAVES).toVar();
	const frame = sampleStrand(rows, instanceIndex, share.mul(growth.hanging));
	const tone = leafTone(leaf, frame.phase);
	const across = leafSide(leaf).mul(0.8).add(tone.mul(0.6).sub(0.3));
	const axis = frame.side.mul(across).add(frame.out.mul(0.4)).add(frame.dir.mul(0.55));
	return {
		...orientLeaf(axis, frame.out.add(vec3(0, 0.4, 0))),
		petiole: frame.pos,
		size: leafSize
			.mul(mix(1.1, 0.6, share))
			.mul(tone.mul(0.4).add(0.8))
			.mul(smoothstep(0.02, 0.5, growth.hanging)),
		species: float(SPECIES),
		tone,
		crown: tone.mul(0.55).add(share.mul(0.35)).add(0.1)
	};
}
