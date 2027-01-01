/** Owns the pavement target and the solid draws for one scene and one structural plan. */

import type { MeshStandardNodeMaterial, Scene, WebGPURenderer } from 'three/webgpu';
import { Buildings } from '../sim/buildings/buildings.ts';
import type { CityChanges } from '../sim/city/city-snapshot.ts';
import type { CityScene } from '../sim/city-scene.ts';
import { sceneRoots } from '../sim/scene-query.ts';
import { blockMaterial, blockSolid } from './block-solids.ts';
import { bridgeMaterial, bridgeSolid } from './bridge-solids.ts';
import { CityUniforms, PathsUniforms } from './flow-style.ts';
import { type FlowView, flowView } from './flow-view.ts';
import { PavingMask } from './paving-mask.ts';
import { type PavingMaterial, pavingMaterial } from './paving-material.ts';
import { SolidDraw } from './solid-draw.ts';
import type { Triangles } from './triangle-batch.ts';
import { buildingSolids, portsSolid, unitMaterial } from './unit-solids.ts';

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
	private blocks?: SolidDraw;
	private units?: SolidDraw;
	private ports?: SolidDraw;
	private bridges?: SolidDraw;
	private source?: CityScene;
	private view?: FlowView;
	/** True while a `Buildings` node draws the units of the current City. */
	private dressed = false;

	/** Reads the current snapshots only when the watched scene is dirty. */
	sync(renderer: WebGPURenderer, stage: Scene, source: CityScene): PavingMaterial | undefined {
		if (source !== this.source) this.clearSolids();
		const view = flowView(source);
		if (!view) {
			this.dispose();
			return;
		}
		const dressed = isDressed(source, view);
		const redressed = dressed !== this.dressed;
		if (!redressed && this.view?.city === view.city && this.view?.plan === view.plan)
			return this.material;
		this.dressed = dressed;
		const changes = !redressed && this.view && localChanges(this.view, view);
		if (changes && this.mask) {
			this.mask.update(renderer, view, changes);
			this.updateSolids(view, changes, this.view?.plan.ports !== view.plan.ports);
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
			this.addBuildings(stage, view);
			if (view.bridges.length) {
				this.bridgeMat ??= bridgeMaterial(this.material);
				const records = view.bridges.map((bridge) => bridgeSolid(view, bridge));
				this.bridges = new SolidDraw(stage, records, this.bridgeMat);
			}
		} catch (error) {
			this.dispose();
			throw error;
		}
	}

	/**
	 * Active CPU massing supersedes the renderer-only blockHeight placeholders (A7). The facades of a
	 * `Buildings` node supersede both, which leaves the ports.
	 */
	private addBuildings(stage: Scene, view: FlowView): void {
		const { city, blocks, plan } = view;
		if (city && !city.massingActive) {
			this.blockMat ??= blockMaterial(this.city);
			this.blocks = new SolidDraw(stage, blocks.map(blockSolid), this.blockMat);
		}
		if (!city?.units.length && !plan.ports.length) return;
		this.unitMat ??= unitMaterial();
		const { units, ports } = buildingSolids(city, blocks.keys());
		if (city?.units.length && !this.dressed)
			this.units = new SolidDraw(stage, [...units.values()], this.unitMat);
		// Street ports follow under the first index after the last block.
		const records = [...ports.values(), portsSolid(plan.ports)];
		this.ports = new SolidDraw(stage, records, this.unitMat);
	}

	private updateSolids(
		view: FlowView,
		{ cells, edges }: CityChanges,
		streetPortsChanged: boolean
	): void {
		this.blocks?.replace(new Map([...cells].map((cell) => [cell, blockSolid(view.blocks[cell])])));
		if (this.units || this.ports) {
			const { units, ports } = buildingSolids(view.city, cells);
			if (streetPortsChanged) ports.set(view.blocks.length, portsSolid(view.plan.ports));
			this.units?.replace(units);
			this.ports?.replace(ports);
		}
		if (this.bridges && edges.size) this.bridges.replace(changedBridges(view, edges));
	}
}

/** Whether some `Buildings` node gives facades to the units of this view. Only massing has units. */
function isDressed(scene: CityScene, { city }: FlowView): boolean {
	if (!city?.massingActive) return false;
	return [...sceneRoots(scene, Buildings)].some((node) => node.city?.snapshot === city);
}

/** Changes are relative to the preceding city revision. A missed intermediate edit needs a rebuild. */
function localChanges(previous: FlowView, view: FlowView): CityChanges | undefined {
	if (view.network !== previous.network) return;
	if (Boolean(view.city) !== Boolean(previous.city)) return;
	if (Boolean(view.city?.units.length) !== Boolean(previous.city?.units.length)) return;
	if (Boolean(view.plan.ports.length) !== Boolean(previous.plan.ports.length)) return;
	if (!view.city || !previous.city) {
		const edges = new Set([...previous.plan.changed, ...view.plan.changed]);
		const cells = new Set([...previous.plan.cells, ...view.plan.cells]);
		return { full: false, edges, cells };
	}
	const { revision, changes } = view.city;
	if (revision !== previous.city.revision + 1 || changes.full) return;
	if (changes.cells.size + changes.edges.size <= localLimit) return changes;
}

function changedBridges(view: FlowView, edges: ReadonlySet<number>): Map<number, Triangles> {
	const changed = new Map<number, Triangles>();
	for (const [index, bridge] of view.bridges.entries()) {
		const { sections } = bridge.deck;
		const ends = [sections[0], sections[sections.length - 1]];
		if (ends.some(({ street }) => street !== undefined && edges.has(street)))
			changed.set(index, bridgeSolid(view, bridge));
	}
	return changed;
}
