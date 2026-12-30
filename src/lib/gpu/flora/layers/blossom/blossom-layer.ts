/** Blossoms and fruit on all hosts. Only clusters that bloom or bear on the day are drawn (A8). */

import { uniform } from 'three/tsl';
import { Box3, MathUtils } from 'three/webgpu';
import { SPECIES_LIST } from '../../../../sim/flora/contracts/species-catalog.ts';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import {
	BLOSSOM_STRIDE,
	type BlossomHost,
	type BlossomLayer as BlossomRecords
} from '../../../../sim/flora/growers/blossom/blossom-types.ts';
import type { FloraLook } from '../../flora-uniforms.ts';
import { type FloraContext, type FloraLayer, INSTANCE_BUDGET } from '../flora-layer.ts';
import { InstanceRows } from '../instance-rows.ts';
import { InstancedDraw } from '../instanced-draw.ts';
import { createBlossomGeometry } from './blossom-geometry.ts';
import { createBlossomMaterial } from './blossom-material.ts';
import type { BlossomParents } from './cluster-parent.ts';

const YEAR = 365;
/** Most drawn plants per host. Clusters on plants beyond it are dropped. */
const HOST_BUDGET: Readonly<Record<BlossomHost, number>> = {
	climbing: INSTANCE_BUDGET.climbing,
	hanging: INSTANCE_BUDGET.hanging,
	deck: INSTANCE_BUDGET.stems,
	tree: INSTANCE_BUDGET.branches
};
const hosts = Object.keys(HOST_BUDGET) as BlossomHost[];

/** Clusters on one kind of host. */
interface Family {
	readonly kind: BlossomHost;
	readonly rows: InstanceRows;
	readonly draw: InstancedDraw;
	/** Plan records behind `rows`. */
	source?: BlossomRecords;
	count: number;
	lastDay: number;
}

/** Owns the cluster buffers and one draw per host. Must sync after its hosts. */
export class BlossomLayer implements FloraLayer {
	private readonly families: readonly Family[];
	/** Lowest wall foot in meters. */
	private readonly ground = uniform(0);

	/** Attaches four empty draws that read the live curves of `parents`. */
	constructor({ group, uniforms, isWebGpu }: FloraContext, parents: BlossomParents) {
		this.families = hosts.map((kind) => {
			const rows = new InstanceRows(BLOSSOM_STRIDE / 4, isWebGpu);
			const source = { kind, clusters: rows, parents, ground: this.ground };
			const draw = new InstancedDraw(group, {
				name: `flora-blossoms-${kind}`,
				template: createBlossomGeometry,
				material: createBlossomMaterial(source, uniforms),
				order: 3
			});
			return { kind, rows, draw, count: 0, lastDay: Number.NaN };
		});
	}

	/** Uploads the clusters of every host whose records changed, in the order of their buds. */
	sync({ blossoms, surfaces }: FloraPlan): void {
		const feet = surfaces.walls.map(({ origin }) => origin[1]);
		this.ground.value = feet.length > 0 ? Math.min(...feet) : 0;
		for (const family of this.families) {
			const source = blossoms[family.kind];
			if (source === family.source) continue;
			const records = inBloomOrder(source, HOST_BUDGET[family.kind]);
			family.count = records.length / BLOSSOM_STRIDE;
			family.rows.replace(family.count, records);
			family.draw.fill(family.count, new Box3());
			family.source = source;
			family.lastDay = Number.NaN;
		}
	}

	/** Draws every family up to its last cluster with a bud, flower or fruit. */
	track({ dayOfYear }: FloraLook): void {
		for (const family of this.families) {
			if (dayOfYear === family.lastDay) continue;
			family.lastDay = dayOfYear;
			family.draw.show(activeCount(family.rows.data, family.count, dayOfYear));
		}
	}

	/** Releases draws and buffers. Repeated calls are harmless. */
	dispose(): void {
		for (const { rows, draw } of this.families) {
			draw.dispose();
			rows.dispose();
		}
	}
}

/** Sorted records on drawn hosts, so the live draw can omit all trailing dormant clusters. */
function inBloomOrder({ count, clusters }: BlossomRecords, hostBudget: number): Float32Array {
	const firstBud = (at: number) =>
		SPECIES_LIST[clusters[at + 4]].calendar.budDay - clusters[at + 9];
	const order = Array.from({ length: count }, (_, i) => i * BLOSSOM_STRIDE)
		.filter((at) => clusters[at] < hostBudget)
		.slice(0, INSTANCE_BUDGET.clusters)
		.sort((a, b) => firstBud(a) - firstBud(b));
	const sorted = new Float32Array(order.length * BLOSSOM_STRIDE);
	for (const [i, at] of order.entries()) {
		sorted.set(clusters.subarray(at, at + BLOSSOM_STRIDE), i * BLOSSOM_STRIDE);
	}
	return sorted;
}

function activeCount(records: Float32Array, count: number, dayOfYear: number): number {
	for (let i = count - 1; i >= 0; i--) {
		const at = i * BLOSSOM_STRIDE;
		const day = dayOfYear + records[at + 9];
		const { budDay, bloomEnd, fruitDay, fruitEnd } = SPECIES_LIST[records[at + 4]].calendar;
		if (isWithin(day, budDay, bloomEnd) || isWithin(day, fruitDay, fruitEnd)) return i + 1;
	}
	return 0;
}

/** Whether a day lies between two days of the circular year. */
function isWithin(day: number, start: number, end: number): boolean {
	const span = MathUtils.euclideanModulo(end - start, YEAR);
	return MathUtils.euclideanModulo(day - start, YEAR) < span;
}
