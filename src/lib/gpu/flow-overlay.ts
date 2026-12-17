/** Owns the pavement target and the two solid draws for one scene and one structural plan. */

import {
	type BufferGeometry,
	Mesh,
	type MeshStandardNodeMaterial,
	type Scene,
	type WebGPURenderer
} from 'three/webgpu';
import type { CityChanges } from '../sim/city/city-snapshot.ts';
import type { CityScene } from '../sim/city-scene.ts';
import { blockMaterial, blockSolid } from './block-solids.ts';
import { bridgeMaterial, bridgeSolid } from './bridge-solids.ts';
import { CityUniforms, PathsUniforms } from './flow-style.ts';
import { type FlowView, flowView } from './flow-view.ts';
import { PavingMask } from './paving-mask.ts';
import { type PavingMaterial, pavingMaterial } from './paving-material.ts';
import { TriangleBatch, type Triangles } from './triangle-batch.ts';
import { portSolid, unitMaterial, unitSolid } from './unit-solids.ts';

const localLimit = 64;

/** A8 structural changes follow snapshot identity. Materials and same-size mask targets persist. */
export class FlowOverlay {
	readonly paths = new PathsUniforms();
	readonly city = new CityUniforms();
	private mask?: PavingMask;
	private material?: PavingMaterial;
	private blockMat?: MeshStandardNodeMaterial;
	private unitMat?: MeshStandardNodeMaterial;
	private bridgeMat?: MeshStandardNodeMaterial;
	private blocks?: Solids;
	private units?: Solids;
	private ports?: Solids;
	private bridges?: Solids;
	private source?: CityScene;
	private view?: FlowView;

	/** Reads the current snapshots only when the watched scene is dirty. */
	sync(renderer: WebGPURenderer, stage: Scene, source: CityScene): PavingMaterial | undefined {
		if (source !== this.source) this.clearSolids();
		const view = flowView(source);
		if (!view) {
			this.dispose();
			return;
		}
		if (this.view?.city === view.city && this.view?.plan === view.plan) return this.material;
		const changes = this.view && localChanges(this.view, view);
		if (changes && this.mask) {
			this.mask.update(renderer, view, changes);
			updateSolids(this.blocks, this.bridges, view, changes);
		} else {
			this.rebuild(renderer, stage, view);
		}
		this.view = view;
		this.source = source;
		return this.material;
	}

	/** Visibility gates the draws. All other live settings are already material uniforms. */
	track(): void {
		this.blocks?.show(this.city.visible && this.city.blockHeight > 0);
		this.units?.show(this.city.visible);
		this.ports?.show(this.city.ports);
		this.bridges?.show(this.paths.visible && this.paths.opacity > 0);
	}

	/** Drops references to the observed scene and releases every owned allocation once. */
	dispose(): void {
		this.source = undefined;
		this.clearSolids();
		this.mask?.dispose();
		this.mask = undefined;
		this.blockMat?.dispose();
		this.blockMat = undefined;
		this.unitMat?.dispose();
		this.unitMat = undefined;
		this.bridgeMat?.dispose();
		this.bridgeMat = undefined;
		this.material = undefined;
	}

	private clearSolids(): void {
		this.view = undefined;
		this.bridges?.dispose();
		this.blocks?.dispose();
		this.units?.dispose();
		this.ports?.dispose();
		this.bridges = this.blocks = this.units = this.ports = undefined;
	}

	private rebuild(renderer: WebGPURenderer, stage: Scene, view: FlowView): void {
		this.clearSolids();
		try {
			if (this.mask && this.material) {
				this.mask.rebuild(renderer, view);
				this.material.bind(this.mask);
			} else {
				this.mask = new PavingMask(renderer, view);
				this.mask.draw(renderer);
				this.material = pavingMaterial(this.mask, this.paths);
			}
			// Active CPU massing supersedes renderer-only blockHeight placeholders (A7).
			if (view.city?.units.length) {
				this.unitMat ??= unitMaterial();
				this.units = new Solids(stage, view.city.units.map(unitSolid), this.unitMat);
			} else if (view.city) {
				this.blockMat ??= blockMaterial(this.city);
				this.blocks = new Solids(stage, view.blocks.map(blockSolid), this.blockMat);
			}
			const allPorts = [...(view.city?.ports ?? []), ...view.plan.ports];
			if (allPorts.length) {
				this.unitMat ??= unitMaterial();
				this.ports = new Solids(stage, allPorts.map(portSolid), this.unitMat);
			}
			if (view.bridges.length) {
				this.bridgeMat ??= bridgeMaterial(this.material);
				this.bridges = new Solids(
					stage,
					view.bridges.map((bridge) => bridgeSolid(view, bridge)),
					this.bridgeMat
				);
			}
		} catch (error) {
			this.dispose();
			throw error;
		}
	}
}

/** Changes are relative to the preceding city revision. A missed intermediate edit needs a rebuild. */
function localChanges(previous: FlowView, view: FlowView): CityChanges | undefined {
	if (view.network !== previous.network) return;
	if (Boolean(view.city) !== Boolean(previous.city)) return;
	if (view.city?.units.length || previous.city?.units.length) return;
	if (!view.city || !previous.city) {
		const edges = new Set([...previous.plan.changed, ...view.plan.changed]);
		const cells = new Set([...previous.plan.cells, ...view.plan.cells]);
		return { full: false, edges, cells };
	}
	const { revision, changes } = view.city;
	if (revision !== previous.city.revision + 1 || changes.full) return;
	if (changes.cells.size + changes.edges.size <= localLimit) return changes;
}

function updateSolids(
	blocks: Solids | undefined,
	bridges: Solids | undefined,
	view: FlowView,
	changes: CityChanges
): void {
	blocks?.replace([...changes.cells], (cell) => blockSolid(view.blocks[cell]));
	if (!bridges || !changes.edges.size) return;
	const indices = view.bridges.flatMap(({ deck }, index) => {
		const ends = [deck.sections[0], deck.sections[deck.sections.length - 1]];
		return ends.some(({ street }) => street !== undefined && changes.edges.has(street))
			? [index]
			: [];
	});
	bridges.replace(indices, (index) => bridgeSolid(view, view.bridges[index]));
}

/** One shared material and one packed draw with stable record slots. */
class Solids {
	private batch: TriangleBatch;
	private readonly mesh: Mesh<BufferGeometry, MeshStandardNodeMaterial>;
	private disposed = false;

	/** Attaches a block or bridge draw. The overlay owns the shared material lifetime. */
	constructor(
		stage: Scene,
		private readonly records: Triangles[],
		material: MeshStandardNodeMaterial
	) {
		this.batch = new TriangleBatch(records);
		this.mesh = new Mesh(this.batch.geometry, material);
		// The shader can raise every roof beyond the original vertex bounds.
		this.mesh.frustumCulled = false;
		this.mesh.castShadow = this.mesh.receiveShadow = true;
		stage.add(this.mesh);
	}

	/** Replaces modified slots. Reallocate only when a record grows beyond its capacity. */
	replace(indices: number[], build: (index: number) => Triangles): void {
		if (!indices.length) return;
		for (const index of indices) this.records[index] = build(index);
		if (this.batch.update(this.records, indices)) return;
		this.batch.dispose();
		this.batch = new TriangleBatch(this.records);
		this.mesh.geometry = this.batch.geometry;
	}

	/** Avoids submitting empty vertex buffers. */
	show(visible: boolean): void {
		this.mesh.visible = visible && this.batch.geometry.drawRange.count > 0;
	}

	/** Detaches the draw and releases its vertex buffers once. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.mesh.removeFromParent();
		this.batch.dispose();
	}
}
