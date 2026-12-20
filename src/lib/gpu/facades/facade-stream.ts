/** One reusable indexed facade mesh: grows storage only when a build outgrows it (A8 structure). */

import {
	type Box3,
	BufferAttribute,
	BufferGeometry,
	type Material,
	Mesh,
	Sphere,
	StaticDrawUsage
} from 'three/webgpu';
import type { FacadeMeshBuffers } from '../../sim/grammars/index.ts';

/** Vertex streams of `FacadeMeshBuffers` with their shader attribute names and sizes. */
export const FACADE_ATTRIBUTES = [
	['position', 'positions', 3],
	['normal', 'normals', 3],
	['uv', 'uvs', 2],
	['matMeta', 'matMeta', 4]
] as const;
/** Headroom factor when storage grows, so small edits do not reallocate. */
const GROWTH = 1.5;

/** Opaque or glass stream of one facade draw. Structure edits upload only the used prefix. */
export class FacadeStream {
	readonly mesh: Mesh<BufferGeometry, Material>;
	private vertexCapacity = 0;
	private indexCapacity = 0;
	private uploads = 0;
	private disposed = false;

	/** Creates an empty mesh that casts and receives shadows. */
	constructor(material: Material) {
		this.mesh = new Mesh(new BufferGeometry(), material);
		this.mesh.castShadow = this.mesh.receiveShadow = true;
	}

	/** Number of buffer uploads so far; uniform-cadence changes leave it unchanged. */
	get uploadCount(): number {
		return this.uploads;
	}

	/**
	 * Structure cadence: copies a build into the retained buffers and narrows the draw range.
	 *
	 * @param data - Tight prefix streams from a grammar build.
	 * @param bounds - World bounds of the whole facade, shared by both streams.
	 */
	write(data: FacadeMeshBuffers, bounds: Box3): void {
		const indexCount = data.indices.length;
		const outgrown = data.vertexCount > this.vertexCapacity || indexCount > this.indexCapacity;
		if (!this.vertexCapacity || outgrown) {
			this.allocate(data.vertexCount, indexCount);
		}
		const geometry = this.mesh.geometry;
		for (const [name, key, size] of FACADE_ATTRIBUTES) {
			const attribute = geometry.getAttribute(name) as BufferAttribute;
			attribute.array.set(data[key]);
			upload(attribute, data.vertexCount * size);
		}
		const index = geometry.getIndex();
		if (index) {
			index.array.set(data.indices);
			upload(index, indexCount);
		}
		geometry.setDrawRange(0, indexCount);
		geometry.boundingBox = bounds.clone();
		geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
		this.uploads++;
	}

	/** Detaches the mesh and releases its geometry once; the material belongs to the shading. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.mesh.removeFromParent();
		this.mesh.geometry.dispose();
	}

	private allocate(vertexCount: number, indexCount: number): void {
		const geometry = this.mesh.geometry;
		if (this.vertexCapacity) geometry.dispose();
		// Never allocate empty GPU buffers, e.g. for a facade without glazing.
		this.vertexCapacity = Math.max(1, vertexCount, Math.ceil(this.vertexCapacity * GROWTH));
		this.indexCapacity = Math.max(3, indexCount, Math.ceil(this.indexCapacity * GROWTH));
		for (const [name, , size] of FACADE_ATTRIBUTES) {
			const array = new Float32Array(this.vertexCapacity * size);
			geometry.setAttribute(name, new BufferAttribute(array, size).setUsage(StaticDrawUsage));
		}
		const indices = new Uint32Array(this.indexCapacity);
		geometry.setIndex(new BufferAttribute(indices, 1).setUsage(StaticDrawUsage));
	}
}

function upload(attribute: BufferAttribute, count: number): void {
	attribute.clearUpdateRanges();
	if (count > 0) attribute.addUpdateRange(0, count);
	attribute.needsUpdate = true;
}
