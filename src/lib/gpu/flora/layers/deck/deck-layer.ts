/** Roof planting: grasses, sedum mats and shrubs that bend in one elastic simulation (A5, A8). */

import { instanceIndex, uniform } from 'three/tsl';
import type { WebGPURenderer } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import {
	CUSHION_STRIDE,
	type DeckPlan,
	STEM_STRIDE,
	TUSSOCK_STRIDE
} from '../../../../sim/flora/growers/deck/deck-types.ts';
import { ElasticWindSim } from '../../../../sim/flora/physics/elastic-wind.ts';
import type { WindField } from '../../../../sim/flora/physics/wind-field.ts';
import { createLeafGeometry } from '../../craft/leaf-silhouette.ts';
import type { FloraLook, FloraUniforms } from '../../flora-uniforms.ts';
import { type FloraContext, type FloraLayer, INSTANCE_BUDGET } from '../flora-layer.ts';
import { InstanceRows } from '../instance-rows.ts';
import { InstancedDraw, pointBounds } from '../instanced-draw.ts';
import { hasLeaves } from '../leaf-season.ts';
import { createTubeGeometry } from '../wood-material.ts';
import { createGrassMaterial, createTussockGeometry } from './grass-material.ts';
import { createSedumGeometry } from './sedum-geometry.ts';
import { createSedumMaterial } from './sedum-material.ts';
import {
	createShrubLeafMaterial,
	createShrubStemMaterial,
	SHRUB_LEAVES
} from './shrub-material.ts';

/** Reach of a plant around its packed point in meters. */
const MARGIN = 1.4;

/** Buffers that the deck draws and their blossoms read. */
export class DeckRows {
	readonly tussocks: InstanceRows;
	readonly cushions: InstanceRows;
	readonly stems: InstanceRows;
	/** Bend of all bodies: tussocks, then cushions, then shrub trunks. */
	readonly motion: InstanceRows;
	/** Body of the first cushion. */
	readonly firstCushion = uniform(0, 'uint');

	/** Creates empty buffers. */
	constructor(isWebGpu: boolean) {
		this.tussocks = new InstanceRows(TUSSOCK_STRIDE / 4, isWebGpu);
		this.cushions = new InstanceRows(CUSHION_STRIDE / 4, isWebGpu);
		this.stems = new InstanceRows(STEM_STRIDE / 4, isWebGpu);
		this.motion = new InstanceRows(1, isWebGpu);
	}

	/** Releases all buffers. Repeated calls are harmless. */
	dispose(): void {
		for (const rows of [this.tussocks, this.cushions, this.stems, this.motion]) rows.dispose();
	}
}

/** Owns the deck buffers, their physics and four draws. */
export class DeckLayer implements FloraLayer {
	/** Buffers that deck blossoms read. */
	readonly rows: DeckRows;
	private readonly grass: InstancedDraw;
	private readonly sedum: InstancedDraw;
	private readonly stems: InstancedDraw;
	private readonly leaves: InstancedDraw;
	private plan?: DeckPlan;
	private sim?: ElasticWindSim;

	/** Attaches four empty draws. */
	constructor({ group, uniforms, isWebGpu }: FloraContext) {
		const rows = new DeckRows(isWebGpu);
		this.rows = rows;
		this.grass = new InstancedDraw(group, {
			name: 'flora-roof-grass',
			template: createTussockGeometry,
			material: createGrassMaterial(rows.tussocks, rows.motion, uniforms),
			order: 2
		});
		this.sedum = new InstancedDraw(group, {
			name: 'flora-roof-sedum',
			template: createSedumGeometry,
			material: sedumMaterial(rows, uniforms),
			order: 2
		});
		this.stems = new InstancedDraw(group, {
			name: 'flora-shrub-stems',
			template: () => createTubeGeometry(8, 4),
			material: createShrubStemMaterial(rows, uniforms),
			order: 2,
			castShadow: true
		});
		this.leaves = new InstancedDraw(group, {
			name: 'flora-shrub-leaves',
			template: () => createLeafGeometry(SHRUB_LEAVES),
			material: createShrubLeafMaterial(rows, uniforms),
			order: 2,
			castShadow: true
		});
	}

	/** Uploads new plants at rest. */
	sync({ deck }: FloraPlan): void {
		if (deck === this.plan) return;
		const { rows } = this;
		const tussockCount = Math.min(deck.tussockCount, INSTANCE_BUDGET.tussocks);
		const cushionCount = Math.min(deck.cushionCount, INSTANCE_BUDGET.cushions);
		const stemCount = Math.min(deck.stemCount, INSTANCE_BUDGET.stems);
		rows.tussocks.replace(tussockCount, deck.tussocks);
		rows.cushions.replace(cushionCount, deck.cushions);
		rows.stems.replace(stemCount, deck.stems);
		rows.motion.replace(deck.bodies.count);
		rows.firstCushion.value = deck.tussockCount;
		this.sim = new ElasticWindSim(deck.bodies, rows.motion.data);
		this.grass.fill(tussockCount, boundsOf(deck.tussocks, tussockCount, TUSSOCK_STRIDE));
		this.sedum.fill(cushionCount, boundsOf(deck.cushions, cushionCount, CUSHION_STRIDE));
		const shrubs = boundsOf(deck.stems, stemCount, STEM_STRIDE);
		this.stems.fill(stemCount, shrubs);
		this.leaves.fill(stemCount, shrubs);
		this.plan = deck;
	}

	/** Bends all plants and uploads their motion while it changes. */
	step(_renderer: WebGPURenderer, seconds: number, wind: WindField): void {
		if (this.plan?.bodies.count && this.sim?.step(seconds, wind)) this.rows.motion.upload();
	}

	/** Skips the shrub leaves in winter. */
	track({ dayOfYear }: FloraLook): void {
		const isLeafy = hasLeaves(SPECIES_CATALOG.dachstrauch.index, dayOfYear);
		this.leaves.show(isLeafy ? undefined : 0);
	}

	/** Releases draws, physics and buffers. Repeated calls are harmless. */
	dispose(): void {
		for (const draw of [this.grass, this.sedum, this.stems, this.leaves]) draw.dispose();
		this.rows.dispose();
		this.sim = undefined;
	}
}

function sedumMaterial({ cushions, motion, firstCushion }: DeckRows, uniforms: FloraUniforms) {
	const bend = motion.read(instanceIndex.add(firstCushion)).toVar();
	return createSedumMaterial(cushions, bend, uniforms);
}

function boundsOf(data: Float32Array, count: number, stride: number) {
	return pointBounds(data, count, { stride, margin: MARGIN });
}
