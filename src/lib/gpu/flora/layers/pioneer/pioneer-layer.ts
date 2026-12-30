/** Wall pioneers: lichens, mosses and joint tufts in three draws without shadows (A5, A8). */

import type { MeshToonNodeMaterial, WebGPURenderer } from 'three/webgpu';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import {
	PIONEER_STRIDE,
	type PioneerPlan
} from '../../../../sim/flora/growers/pioneer/pioneer-types.ts';
import { PioneerWindSim } from '../../../../sim/flora/physics/pioneer-wind.ts';
import type { WindField } from '../../../../sim/flora/physics/wind-field.ts';
import { type FloraContext, type FloraLayer, INSTANCE_BUDGET } from '../flora-layer.ts';
import { InstanceRows } from '../instance-rows.ts';
import { type DrawParts, InstancedDraw, pointBounds } from '../instanced-draw.ts';
import { createLichenMaterial } from './lichen-material.ts';
import { createMossMaterial } from './moss-material.ts';
import {
	createLichenGeometry,
	createMossGeometry,
	createTuftGeometry
} from './pioneer-geometry.ts';
import { createTuftMaterial } from './tuft-material.ts';

/** One kind of pioneer. */
interface Stratum {
	readonly rows: InstanceRows;
	readonly draw: InstancedDraw;
}

/** Owns the pioneer buffers, the tuft physics and three draws. */
export class PioneerLayer implements FloraLayer {
	private readonly lichens: Stratum;
	private readonly mosses: Stratum;
	private readonly tufts: Stratum;
	private readonly motion: InstanceRows;
	private plan?: PioneerPlan;
	private sim?: PioneerWindSim;

	/** Attaches three empty draws. */
	constructor({ group, uniforms, isWebGpu }: FloraContext) {
		const stratum = (
			name: string,
			template: DrawParts['template'],
			paint: (rows: InstanceRows) => MeshToonNodeMaterial
		): Stratum => {
			const rows = new InstanceRows(PIONEER_STRIDE / 4, isWebGpu);
			const draw = new InstancedDraw(group, { name, template, material: paint(rows), order: 1 });
			return { rows, draw };
		};
		this.motion = new InstanceRows(1, isWebGpu);
		this.lichens = stratum('flora-lichens', createLichenGeometry, (rows) =>
			createLichenMaterial(rows, uniforms)
		);
		this.mosses = stratum('flora-mosses', createMossGeometry, (rows) =>
			createMossMaterial(rows, uniforms)
		);
		this.tufts = stratum('flora-tufts', createTuftGeometry, (rows) =>
			createTuftMaterial(rows, this.motion, uniforms)
		);
	}

	/** Uploads new pioneers, with all tufts at rest. */
	sync({ pioneers }: FloraPlan): void {
		if (pioneers === this.plan) return;
		const { lichens, mosses, tufts } = pioneers;
		fill(this.lichens, pioneers.lichenCount, lichens);
		fill(this.mosses, pioneers.mossCount, mosses);
		const tuftCount = fill(this.tufts, pioneers.tuftCount, tufts);
		this.motion.replace(tuftCount);
		this.sim = new PioneerWindSim({ ...pioneers, tuftCount }, this.motion.data);
		this.plan = pioneers;
	}

	/** Bends the tufts and uploads their motion while it changes. */
	step(_renderer: WebGPURenderer, seconds: number, wind: WindField): void {
		if (this.plan?.tuftCount && this.sim?.step(seconds, wind)) this.motion.upload();
	}

	/** Releases draws, physics and buffers. Repeated calls are harmless. */
	dispose(): void {
		for (const { rows, draw } of [this.lichens, this.mosses, this.tufts]) {
			draw.dispose();
			rows.dispose();
		}
		this.motion.dispose();
		this.sim = undefined;
	}
}

/** Returns the drawn number of plants. */
function fill({ rows, draw }: Stratum, planned: number, records: Float32Array): number {
	const count = Math.min(planned, INSTANCE_BUDGET.pioneers);
	rows.replace(count, records);
	draw.fill(count, pointBounds(records, count, { stride: PIONEER_STRIDE, margin: 0.6 }));
	return count;
}
