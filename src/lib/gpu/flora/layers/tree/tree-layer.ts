/** Street trees: bark, loose leaves and sculpted crowns on spring-driven branches (A5, A8). */

import { cos, float, mix, sin, smoothstep, vec3 } from 'three/tsl';
import {
	InstancedBufferAttribute,
	type InstancedBufferGeometry,
	type Material,
	type WebGPURenderer
} from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import {
	BRANCH_CURVE_STRIDE,
	BRANCH_META,
	BRANCH_META_STRIDE,
	type TreePlan
} from '../../../../sim/flora/growers/tree/tree-types.ts';
import { TreeMotionSim } from '../../../../sim/flora/physics/tree-motion.ts';
import type { WindField } from '../../../../sim/flora/physics/wind-field.ts';
import { type CrownForm, createCrownGeometry } from '../../craft/crown-lobes.ts';
import { createLeafGeometry, leafNumber } from '../../craft/leaf-silhouette.ts';
import type { Motif } from '../../craft/motif-ink.ts';
import type { FloraLook, FloraUniforms } from '../../flora-uniforms.ts';
import { type FloraContext, type FloraLayer, INSTANCE_BUDGET } from '../flora-layer.ts';
import { InstanceRows } from '../instance-rows.ts';
import { InstancedDraw, pointBounds } from '../instanced-draw.ts';
import {
	createLeafMaterial,
	GOLDEN_ANGLE,
	type LeafSite,
	leafTone,
	orientLeaf
} from '../leaf-material.ts';
import { hasLeaves } from '../leaf-season.ts';
import { createTubeGeometry } from '../wood-material.ts';
import { createBarkMaterial } from './bark-material.ts';
import { type BranchRows, drawnBranch, sampleBranch } from './branch-sample.ts';
import { createCrownMaterial } from './crown-material.ts';

const LEAVES = 22;
/** Largest crown and leaf reach around a branch in meters. */
const MARGIN = 1.6;
/** Offset of the foliage pad radius in a `meta` record, and the least radius that is drawn. */
const PAD_RADIUS = 4;
const LEAST_PAD = 0.02;
const BIRCH = SPECIES_CATALOG.birke.index;
const LINDEN = SPECIES_CATALOG['stadt-linde'].index;

/** Owns the branch buffers, their physics and four draws. */
export class TreeLayer implements FloraLayer {
	/** Buffers that tree blossoms read. */
	readonly rows: BranchRows;
	private readonly bark: InstancedDraw;
	private readonly leaves: InstancedDraw;
	/** Round lindens and low birch domes. */
	private readonly crowns: ReadonlyMap<number, InstancedDraw>;
	private species: ReadonlySet<number> = new Set();
	private plan?: TreePlan;
	private sim?: TreeMotionSim;

	/** Attaches four empty draws. */
	constructor({ group, uniforms, isWebGpu }: FloraContext) {
		const rows = {
			curves: new InstanceRows(BRANCH_CURVE_STRIDE / 4, isWebGpu),
			meta: new InstanceRows(BRANCH_META_STRIDE / 4, isWebGpu),
			motion: new InstanceRows(2, isWebGpu)
		};
		const draw = (name: string, template: ReturnType<typeof onBranches>, material: Material) =>
			new InstancedDraw(group, { name, template, material, order: 2, castShadow: true });
		const crown = (name: string, form: CrownForm, motif: Motif) =>
			draw(
				name,
				onBranches(() => createCrownGeometry(form)),
				createCrownMaterial(rows, uniforms, motif)
			);
		this.rows = rows;
		this.bark = draw(
			'flora-tree-bark',
			onBranches(() => createTubeGeometry(10, 6)),
			createBarkMaterial(rows, uniforms)
		);
		this.leaves = draw(
			'flora-tree-leaves',
			onBranches(() => createLeafGeometry(LEAVES)),
			createLeafMaterial(leafSite(rows, uniforms), uniforms)
		);
		this.crowns = new Map([
			[LINDEN, crown('flora-linden-crowns', 'puff', 'scales')],
			[BIRCH, crown('flora-birch-crowns', 'dome', 'dots')]
		]);
	}

	/** Uploads new trees at rest. Every draw only gets the branches it shows. */
	sync({ tree }: FloraPlan): void {
		if (tree === this.plan) return;
		const count = Math.min(tree.branchCount, INSTANCE_BUDGET.branches);
		this.rows.curves.replace(count, tree.curves);
		this.rows.meta.replace(count, tree.meta);
		this.rows.motion.replace(count);
		this.sim = new TreeMotionSim({ ...tree, branchCount: count }, this.rows.motion.data);
		const bounds = pointBounds(tree.curves, count * 4, { stride: 4, margin: MARGIN });
		const fill = (draw: InstancedDraw, isShown: (branch: number) => boolean) => {
			const shown = Array.from({ length: count }, (_, i) => i).filter(isShown);
			draw.fill(shown.length, bounds, { aBranch: branchAttribute(shown, tree.species) });
		};
		const metaOf = (branch: number, offset: number) =>
			tree.meta[branch * BRANCH_META_STRIDE + offset];
		fill(this.bark, () => true);
		fill(this.leaves, (branch) => metaOf(branch, BRANCH_META.depth) > 0);
		for (const [species, draw] of this.crowns) {
			fill(draw, (i) => tree.species[i] === species && metaOf(i, PAD_RADIUS) > LEAST_PAD);
		}
		this.species = new Set(tree.species.subarray(0, count));
		this.plan = tree;
	}

	/** Sways all branches and uploads their motion while it changes. */
	step(_renderer: WebGPURenderer, seconds: number, wind: WindField): void {
		if (this.plan?.branchCount && this.sim?.step(seconds, wind)) this.rows.motion.upload();
	}

	/** Skips leaves and crowns in winter. */
	track({ dayOfYear }: FloraLook): void {
		const isLeafy = [...this.species].some((species) => hasLeaves(species, dayOfYear));
		this.leaves.show(isLeafy ? undefined : 0);
		for (const [species, draw] of this.crowns) {
			draw.show(hasLeaves(species, dayOfYear) ? undefined : 0);
		}
	}

	/** Releases draws, physics and buffers. Repeated calls are harmless. */
	dispose(): void {
		for (const draw of [this.bark, this.leaves, ...this.crowns.values()]) draw.dispose();
		for (const rows of Object.values(this.rows) as InstanceRows[]) rows.dispose();
		this.sim = undefined;
	}
}

/** Pairs of branch and species index per instance, never empty. */
function branchAttribute(
	branches: readonly number[],
	species: ArrayLike<number>
): InstancedBufferAttribute {
	const pairs = branches.length > 0 ? branches.flatMap((i) => [i, species[i]]) : [0, 0];
	return new InstancedBufferAttribute(new Float32Array(pairs), 2);
}

/** Adds the attribute that `drawnBranch` reads to a template. */
function onBranches(template: () => InstancedBufferGeometry): () => InstancedBufferGeometry {
	return () => template().setAttribute('aBranch', branchAttribute([], []));
}

/** Loose leaves around the crowns. They give way to them as `abstraction` rises. */
function leafSite(rows: BranchRows, { craft, growth, leafSize }: FloraUniforms): LeafSite {
	const leaf = leafNumber();
	const { branch, species } = drawnBranch();
	const share = mix(float(0.3), float(1), leaf.add(0.5).div(LEAVES)).toVar();
	const frame = sampleBranch(rows, growth.trees, branch, share);
	const tone = leafTone(leaf, frame.phase);
	const spin = leaf
		.mul(GOLDEN_ANGLE)
		.add(frame.phase.mul(Math.PI * 2))
		.toVar();
	const radial = frame.side
		.mul(cos(spin))
		.add(frame.out.mul(sin(spin)))
		.toVar();
	// Leaves start on the crown surface and reach past it, which frays the silhouette.
	const reach = frame.padRadius
		.mul(tone.mul(0.32).add(0.58))
		.mul(smoothstep(0.25, 0.95, frame.localGrowth));
	const isOut = smoothstep(share.mul(0.7), share.mul(0.7).add(0.25), frame.localGrowth);
	const detail = smoothstep(0.2, 0.85, craft.abstraction).oneMinus();
	const axis = radial.add(frame.dir.mul(0.4)).add(vec3(0, 0.1, 0));
	return {
		...orientLeaf(axis, vec3(0, 1, 0).add(radial.mul(0.5))),
		petiole: frame.pos.add(radial.mul(reach)),
		size: leafSize.mul(0.86).mul(tone.mul(0.5).add(0.7)).mul(isOut).mul(detail),
		species,
		tone,
		crown: radial.y.mul(0.34).add(tone.mul(0.3)).add(0.46)
	};
}
