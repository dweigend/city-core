/** One instanced draw whose shader places all vertices from instance rows (A5). */

import {
	Box3,
	type BufferAttribute,
	type Group,
	type InstancedBufferGeometry,
	type Material,
	Mesh
} from 'three/webgpu';

/** What one draw shows and how it joins the frame. */
export interface DrawParts {
	readonly name: string;
	/** Creates the template of one instance. Every structural edit takes a new one. */
	readonly template: () => InstancedBufferGeometry;
	readonly material: Material;
	/** Draw order within the opaque or the transparent pass. Buildings use 0. */
	readonly order: number;
	/** Small or flush organs cast no visible shadow and leave this out. */
	readonly castShadow?: boolean;
}

/** Owns the mesh, geometry and material of one draw. */
export class InstancedDraw {
	private readonly mesh: Mesh<InstancedBufferGeometry, Material>;
	private count = 0;

	/** Attaches an empty draw. */
	constructor(
		group: Group,
		private readonly parts: DrawParts
	) {
		this.mesh = new Mesh(parts.template(), parts.material);
		this.mesh.name = parts.name;
		this.mesh.renderOrder = parts.order;
		this.mesh.castShadow = parts.castShadow ?? false;
		this.mesh.receiveShadow = true;
		// Instances sit anywhere in the scene, so the bounds of the template cannot cull them.
		this.mesh.frustumCulled = false;
		this.mesh.visible = false;
		group.add(this.mesh);
	}

	/**
	 * Structure cadence: sets the instance count, the world bounds that the sun shadow window
	 * measures, and optional attributes per instance.
	 */
	fill(count: number, bounds: Box3, attributes: Record<string, BufferAttribute> = {}): void {
		const geometry = this.parts.template();
		for (const [name, attribute] of Object.entries(attributes)) {
			geometry.setAttribute(name, attribute);
		}
		geometry.instanceCount = count;
		geometry.boundingBox = bounds.clone();
		this.mesh.geometry.dispose();
		this.mesh.geometry = geometry;
		this.count = count;
		this.mesh.visible = count > 0;
	}

	/** Uniform cadence: draws only the first `count` instances, all of them by default. */
	show(count = this.count): void {
		this.mesh.geometry.instanceCount = Math.min(this.count, count);
		this.mesh.visible = this.mesh.geometry.instanceCount > 0;
	}

	/** Detaches the draw and releases geometry and material. Repeated calls are harmless. */
	dispose(): void {
		this.mesh.removeFromParent();
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}
}

/** Bounds of points in `stride` floats per record, grown by `margin` meters. */
export function pointBounds(
	data: Float32Array,
	count: number,
	{ stride, margin }: Record<'stride' | 'margin', number>
): Box3 {
	const bounds = new Box3();
	const { min, max } = bounds;
	for (let at = 0; at < count * stride; at += stride) {
		min.set(
			Math.min(min.x, data[at]),
			Math.min(min.y, data[at + 1]),
			Math.min(min.z, data[at + 2])
		);
		max.set(
			Math.max(max.x, data[at]),
			Math.max(max.y, data[at + 1]),
			Math.max(max.z, data[at + 2])
		);
	}
	return bounds.isEmpty() ? bounds : bounds.expandByScalar(margin);
}
