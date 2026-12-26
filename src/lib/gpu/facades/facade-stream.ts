/** One reusable indexed facade mesh: grows storage only when a build outgrows it (A8 structure). */

import * as THREE from 'three/webgpu';
import type { FacadeMeshBuffers } from '../../sim/grammars/index.ts';

/** Vertex streams of `FacadeMeshBuffers` with their shader attribute names and sizes. */
const FACADE_ATTRIBUTES = [
	['position', 'positions', 3],
	['normal', 'normals', 3],
	['uv', 'uvs', 2],
	['matMeta', 'matMeta', 4]
] as const;
/** Headroom factor when storage grows, so small edits do not reallocate. */
const GROWTH = 1.5;
/** Leave 0xffff free for primitive restart. */
const MAX_16_BIT_VERTICES = 0xffff;

/** Opaque or glass stream of one facade draw. Structure edits upload only the used prefix. */
export class FacadeStream {
	readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
	private disposed = false;

	/** Creates an empty mesh that casts and receives shadows. */
	constructor(material: THREE.Material) {
		this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
		this.mesh.geometry.setDrawRange(0, 0);
		this.mesh.castShadow = this.mesh.receiveShadow = true;
		this.mesh.visible = false;
	}

	/** True when the last written build emitted zero triangles. */
	get empty(): boolean {
		return this.mesh.geometry.drawRange.count === 0;
	}

	/**
	 * Structure cadence: copies a build into the retained buffers and narrows the draw range.
	 *
	 * @param data - Tight prefix streams from a grammar build.
	 * @param bounds - World bounds of the whole facade, shared by both streams.
	 */
	write(data: FacadeMeshBuffers, bounds: THREE.Box3): void {
		const { geometry } = this.mesh;
		if (data.indices.length === 0) {
			geometry.setDrawRange(0, 0);
			return;
		}
		writeFacade(geometry, data);
		geometry.boundingBox = bounds.clone();
		geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
	}

	/** Detaches the mesh and releases its geometry; the material belongs to the shading. Idempotent. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.mesh.removeFromParent();
		this.mesh.geometry.dispose();
	}
}

/**
 * Writes a single stream or appends glazing after relief for an instanced draw.
 * Storage grows only on overflow. Bounds must come from the live data, never unused capacity.
 */
export function writeFacade(
	geometry: THREE.BufferGeometry,
	data: FacadeMeshBuffers,
	glass?: FacadeMeshBuffers
): void {
	const vertices = data.vertexCount + (glass?.vertexCount ?? 0);
	const indices = data.indices.length + (glass?.indices.length ?? 0);
	const index = reserve(geometry, vertices, indices);
	for (const [name, key, size] of FACADE_ATTRIBUTES) {
		const attribute = geometry.getAttribute(name) as THREE.BufferAttribute;
		attribute.array.set(data[key]);
		if (glass) attribute.array.set(glass[key], data.vertexCount * size);
		upload(attribute, vertices * size);
	}
	index.array.set(data.indices);
	for (let i = data.indices.length; glass && i < indices; i++) {
		index.array[i] = glass.indices[i - data.indices.length] + data.vertexCount;
	}
	upload(index, indices);
	geometry.setDrawRange(0, indices);
}

/** Static attributes avoid automatic per-frame uploads. Empty streams still need GPU storage. */
function reserve(
	geometry: THREE.BufferGeometry,
	vertices: number,
	indices: number
): THREE.BufferAttribute {
	const index = geometry.getIndex();
	const capacity = geometry.getAttribute('position')?.count ?? 0;
	if (index && vertices <= capacity && indices <= index.count) return index;
	if (index) geometry.dispose();
	const limit = vertices <= MAX_16_BIT_VERTICES ? MAX_16_BIT_VERTICES : Infinity;
	const vertexCount = Math.max(1, vertices, Math.min(limit, Math.ceil(capacity * GROWTH)));
	const indexCount = Math.max(3, indices, Math.ceil((index?.count ?? 0) * GROWTH));
	for (const [name, , size] of FACADE_ATTRIBUTES) {
		const storage = new Float32Array(vertexCount * size);
		geometry.setAttribute(name, new THREE.BufferAttribute(storage, size));
	}
	const IndexArray = vertices <= MAX_16_BIT_VERTICES ? Uint16Array : Uint32Array;
	const next = new THREE.BufferAttribute(new IndexArray(indexCount), 1);
	geometry.setIndex(next);
	return next;
}

/** Replaces the pending upload with the live element range for the next render. */
export function upload(attribute: THREE.BufferAttribute, count: number, start = 0): void {
	attribute.clearUpdateRanges();
	if (count > 0) attribute.addUpdateRange(start, count);
	attribute.needsUpdate = true;
}
