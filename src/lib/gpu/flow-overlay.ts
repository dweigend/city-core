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

interface Drawing {
	readonly mask: PavingMask;
	readonly blocks?: Solids;
	readonly bridges?: Solids;
}

const localLimit = 64;

/** A8 structural changes follow snapshot identity. Styles are retained across scene switches. */
export class FlowOverlay {
	readonly paths = new PathsUniforms();
	readonly city = new CityUniforms();
	private material?: PavingMaterial;
	private drawing?: Drawing;
	private source?: CityScene;
	private view?: FlowView;

	/** Reads the current snapshots only when the watched scene is dirty. */
	sync(renderer: WebGPURenderer, stage: Scene, source: CityScene): PavingMaterial | undefined {
		if (source !== this.source) this.clearDrawing();
		const view = flowView(source);
		if (!view) {
			this.dispose();
			return;
		}
		if (this.view?.city === view.city && this.view?.plan === view.plan) return this.material;
		const changes = this.view && localChanges(this.view, view);
		if (changes && this.drawing) update(this.drawing, renderer, view, changes);
		else {
			this.clearDrawing();
			this.drawing = this.mount(renderer, stage, view);
		}
		this.view = view;
		this.source = source;
		return this.material;
	}

	/** Visibility gates the draws. All other live settings are already material uniforms. */
	track(): void {
		const { blocks, bridges } = this.drawing ?? {};
		if (blocks) blocks.show(this.city.visible && this.city.blockHeight > 0);
		if (bridges) bridges.show(this.paths.visible && this.paths.opacity > 0);
	}

	/** Drops references to the observed scene and releases every owned allocation once. */
	dispose(): void {
		this.source = undefined;
		this.material = undefined;
		this.clearDrawing();
	}

	private clearDrawing(): void {
		this.view = undefined;
		this.drawing?.bridges?.dispose();
		this.drawing?.blocks?.dispose();
		this.drawing?.mask.dispose();
		this.drawing = undefined;
	}

	private mount(renderer: WebGPURenderer, stage: Scene, view: FlowView): Drawing {
		const mask = new PavingMask(renderer, view);
		let blocks: Solids | undefined;
		try {
			mask.draw(renderer);
			if (this.material) this.material.bind(mask);
			else this.material = pavingMaterial(mask, this.paths);
			if (view.city)
				blocks = new Solids(stage, view.blocks.map(blockSolid), blockMaterial(this.city));
			const bridges = view.bridges.length
				? new Solids(
						stage,
						view.bridges.map((bridge) => bridgeSolid(view, bridge)),
						bridgeMaterial(this.material)
					)
				: undefined;
			return { mask, blocks, bridges };
		} catch (error) {
			blocks?.dispose();
			mask.dispose();
			this.material = undefined;
			throw error;
		}
	}
}

/** Changes are relative to the preceding city revision. A missed intermediate edit needs a rebuild. */
function localChanges(previous: FlowView, view: FlowView): CityChanges | undefined {
	if (view.network !== previous.network) return;
	if (Boolean(view.city) !== Boolean(previous.city)) return;
	if (!view.city || !previous.city) {
		const edges = new Set([...previous.plan.changed, ...view.plan.changed]);
		const cells = new Set([...previous.plan.cells, ...view.plan.cells]);
		return { full: false, edges, cells };
	}
	const { revision, changes } = view.city;
	if (revision !== previous.city.revision + 1 || changes.full) return;
	if (changes.cells.size + changes.edges.size <= localLimit) return changes;
}

function update(
	drawing: Drawing,
	renderer: WebGPURenderer,
	view: FlowView,
	changes: CityChanges
): void {
	drawing.mask.update(renderer, view, changes);
	drawing.blocks?.replace([...changes.cells], (cell) => blockSolid(view.blocks[cell]));
	if (!drawing.bridges || !changes.edges.size) return;
	const indices = view.bridges.flatMap(({ deck }, index) => {
		const ends = [deck.sections[0], deck.sections[deck.sections.length - 1]];
		return ends.some(({ street }) => street !== undefined && changes.edges.has(street))
			? [index]
			: [];
	});
	drawing.bridges.replace(indices, (index) => bridgeSolid(view, view.bridges[index]));
}

/** One material and one packed draw with stable record slots. */
class Solids {
	private batch: TriangleBatch;
	private readonly mesh: Mesh<BufferGeometry, MeshStandardNodeMaterial>;
	private disposed = false;

	/** Attaches a block or bridge draw. Geometry stays resident across live style changes. */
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

	/** Detaches the draw and releases all of its buffers and material bindings. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.mesh.removeFromParent();
		this.batch.dispose();
		this.mesh.material.dispose();
	}
}
