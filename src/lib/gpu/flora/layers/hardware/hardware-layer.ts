/** All eco-hardware of a city in one opaque and one translucent draw (A5, A8). */

import { type BufferGeometry, type Material, Mesh } from 'three/webgpu';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import type {
	HardwareItem,
	HardwareKind,
	HardwarePlan
} from '../../../../sim/flora/growers/hardware/hardware-types.ts';
import { rng } from '../../../../sim/seeded-random.ts';
import type { FloraContext, FloraLayer } from '../flora-layer.ts';
import { cisternBarrel } from './cistern-barrel.ts';
import { downpipe, dripPipe } from './cistern-pipes.ts';
import { cisternSites } from './cistern-site.ts';
import { createEcoMaterial } from './eco-material.ts';
import { type EcoAsset, ecoFrame, mergeEcoParts, placeParts } from './eco-parts.ts';
import { algaeColumns, climbingTrellis } from './facade-elements.ts';
import { createGlassMaterial } from './glass-material.ts';
import { plantingBed, solarPergola } from './roof-elements.ts';
import { plantedBowl, timberBench, treePit } from './street-elements.ts';
import { ceramicPockets, habitatPanel } from './wall-panels.ts';

/** Most vertices per draw. A huge city gives up its smallest elements first. */
const VERTEX_BUDGET = 1_500_000;

/** Builds one element in its own frame. */
type Builder = (item: HardwareItem, random: () => number) => EcoAsset;

/** In build order: beds and cisterns come before them, and flush tiles are the first to go. */
const builders: Readonly<Record<HardwareKind, Builder>> = {
	pergola: solarPergola,
	'tree-pit': treePit,
	algae: algaeColumns,
	bench: timberBench,
	bowl: plantedBowl,
	trellis: climbingTrellis,
	pockets: ceramicPockets,
	habitat: habitatPanel
};
const kinds = Object.keys(builders) as HardwareKind[];

/** Owns both merged draws. Only the opaque one casts shadows. */
export class HardwareLayer implements FloraLayer {
	private readonly solid: Mesh<BufferGeometry, Material>;
	private readonly glass: Mesh<BufferGeometry, Material>;
	private plan?: HardwarePlan;

	/** Attaches two empty draws. */
	constructor({ group, uniforms }: FloraContext) {
		this.solid = new Mesh(mergeEcoParts([]), createEcoMaterial(uniforms));
		this.solid.name = 'flora-hardware';
		this.solid.castShadow = true;
		this.glass = new Mesh(mergeEcoParts([]), createGlassMaterial(uniforms));
		this.glass.name = 'flora-hardware-glass';
		// Glass draws after the walls and plants behind it.
		this.glass.renderOrder = 2;
		for (const mesh of [this.solid, this.glass]) {
			mesh.receiveShadow = true;
			mesh.visible = false;
			group.add(mesh);
		}
	}

	/** Builds and merges all elements of a new plan. */
	sync(plan: FloraPlan): void {
		if (plan.hardware === this.plan) return;
		const { solid, glass } = buildAll(plan);
		replaceGeometry(this.solid, solid);
		replaceGeometry(this.glass, glass);
		this.plan = plan.hardware;
	}

	/** Releases both draws. Repeated calls are harmless. */
	dispose(): void {
		for (const mesh of [this.solid, this.glass]) {
			mesh.removeFromParent();
			mesh.geometry.dispose();
			mesh.material.dispose();
		}
	}
}

function buildAll(plan: FloraPlan): Record<'solid' | 'glass', BufferGeometry[]> {
	const { beds, items, dripLines } = plan.hardware;
	const walls = new Map(plan.surfaces.walls.map((wall) => [wall.key, wall]));
	const solid: BufferGeometry[] = [
		...beds.flatMap(plantingBed),
		...cisternSites(plan).flatMap((site) => [
			...placeParts(cisternBarrel(site.cistern), site.frame),
			...downpipe(site, plan)
		]),
		...dripLines.flatMap((line) => {
			const wall = walls.get(line.wallKey);
			return wall ? [dripPipe(line, wall)] : [];
		})
	];
	const glass: BufferGeometry[] = [];
	let vertices = countVertices(solid);
	for (const item of kinds.flatMap((kind) => items.filter((entry) => entry.kind === kind))) {
		if (vertices > VERTEX_BUDGET) break;
		const asset = builders[item.kind](item, rng(item.seed));
		const frame = ecoFrame(item.origin, item.w);
		solid.push(...placeParts(asset.solid, frame));
		glass.push(...placeParts(asset.glass ?? [], frame));
		vertices += countVertices(asset.solid);
	}
	return { solid, glass };
}

function countVertices(parts: readonly BufferGeometry[]): number {
	return parts.reduce((sum, part) => sum + part.getAttribute('position').count, 0);
}

function replaceGeometry(mesh: Mesh<BufferGeometry, Material>, parts: BufferGeometry[]): void {
	mesh.geometry.dispose();
	mesh.geometry = mergeEcoParts(parts);
	mesh.visible = parts.length > 0;
}
