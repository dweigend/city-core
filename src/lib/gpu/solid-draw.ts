/** One casting draw over replaceable triangle records, shared by city blocks, buildings and bridges. */

import { type BufferGeometry, Mesh, type MeshStandardNodeMaterial, type Scene } from 'three/webgpu';
import { TriangleBatch, type Triangles } from './triangle-batch.ts';

/** One shared material and one packed draw with stable record slots. */
export class SolidDraw {
	private batch: TriangleBatch;
	private readonly mesh: Mesh<BufferGeometry, MeshStandardNodeMaterial>;
	private disposed = false;

	/** Attaches the draw. The caller owns the shared material and its lifetime. */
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
	replace(changed: ReadonlyMap<number, Triangles>): void {
		if (!changed.size) return;
		for (const [index, record] of changed) this.records[index] = record;
		const indices = [...changed.keys()];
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
