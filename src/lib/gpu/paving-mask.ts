/** Rasterizes the two vector layers to a single multisampled texture on structural changes only. */

import { attribute } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { CityChanges } from '../sim/city/city-snapshot.ts';
import { bounds, midpoint, type Point } from '../sim/grid/planar-geometry.ts';
import type { FlowView } from './flow-view.ts';
import { Paving } from './paving.ts';
import { TriangleBatch } from './triangle-batch.ts';

/** Fixed crop independent of the camera, in world XZ meters. */
interface MaskFrame {
	readonly center: Point;
	readonly size: number;
	readonly pixels: number;
}

const resolution = { min: 512, max: 4096, margin: 4, perMeter: 8, perLane: 24 };

/** Owns the render target, material pair and range-addressable mask geometry. */
export class PavingMask {
	frame: MaskFrame;
	target: THREE.RenderTarget;
	paving: Paving;
	private batch: TriangleBatch;
	private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
	private readonly scene = new THREE.Scene();
	private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial[]>;
	private disposed = false;

	/** Allocates the vector records and MSAA target. Call draw after attaching to a renderer. */
	constructor(renderer: THREE.WebGPURenderer, view: FlowView) {
		this.frame = maskFrame(view);
		fitCamera(this.camera, this.frame);
		this.target = makeTarget(renderer, this.frame.pixels);
		this.paving = new Paving(view);
		this.batch = this.pack();
		this.mesh = new THREE.Mesh(this.batch.geometry, [material(false), material(true)]);
		this.mesh.frustumCulled = false;
		this.scene.add(this.mesh);
	}

	/** Rebuilds mask geometry while reusing the RenderTarget whenever resolution is unchanged. */
	rebuild(renderer: THREE.WebGPURenderer, view: FlowView): void {
		const next = maskFrame(view);
		if (next.pixels !== this.frame.pixels) {
			this.target.dispose();
			this.target = makeTarget(renderer, next.pixels);
		}
		this.frame = next;
		fitCamera(this.camera, next);
		this.paving = new Paving(view);
		this.batch.dispose();
		this.batch = this.pack();
		this.mesh.geometry = this.batch.geometry;
		this.draw(renderer);
	}

	/** Replaces local records when possible, then resolves the two mask layers on the GPU. */
	update(renderer: THREE.WebGPURenderer, view: FlowView, changes: CityChanges): void {
		const indices = this.paving.update(view, changes);
		if (!indices.length) return;
		if (!this.batch.update(this.paving.records, indices)) {
			this.batch.dispose();
			this.batch = this.pack();
			this.mesh.geometry = this.batch.geometry;
		}
		this.draw(renderer);
	}

	/** Preserves the caller's render target and clear state, including on a failed submission. */
	draw(renderer: THREE.WebGPURenderer): void {
		const previous = renderer.getRenderTarget();
		const face = renderer.getActiveCubeFace();
		const level = renderer.getActiveMipmapLevel();
		const clear = renderer.getClearColor(new THREE.Color());
		const alpha = renderer.getClearAlpha();
		const auto = renderer.autoClear;
		try {
			renderer.autoClear = true;
			renderer.setRenderTarget(this.target);
			renderer.setClearColor(0, 0);
			renderer.render(this.scene, this.camera);
			const { backend } = renderer;
			if (
				!this.target.texture.mipmapsAutoUpdate &&
				'generateMipmaps' in backend &&
				typeof backend.generateMipmaps === 'function'
			)
				backend.generateMipmaps(this.target.texture);
		} finally {
			renderer.setRenderTarget(previous, face, level);
			renderer.setClearColor(clear, alpha);
			renderer.autoClear = auto;
		}
	}

	/** Releases the color texture, multisample attachments, geometry and both materials once. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.mesh.removeFromParent();
		this.batch.dispose();
		for (const item of this.mesh.material) item.dispose();
		this.target.dispose();
	}

	private pack(): TriangleBatch {
		const batch = new TriangleBatch(this.paving.records, this.paving.holes);
		batch.split(this.paving.clipped);
		return batch;
	}
}

function maskFrame({ rings, laneWidth }: FlowView): MaskFrame {
	const { min, max } = bounds(rings.flat());
	const size = Math.max(max[0] - min[0], max[1] - min[1]) + 2 * resolution.margin;
	const pitch = Math.max(resolution.perMeter, resolution.perLane / laneWidth);
	const pixels = THREE.MathUtils.clamp(Math.ceil(size * pitch), resolution.min, resolution.max);
	return { size, pixels, center: midpoint(min, max) };
}

function fitCamera(camera: THREE.OrthographicCamera, { center, size }: MaskFrame): void {
	const radius = size / 2;
	camera.left = -radius;
	camera.right = radius;
	camera.top = radius;
	camera.bottom = -radius;
	camera.position.set(center[0], -center[1], 1);
	camera.updateProjectionMatrix();
}

function makeTarget(renderer: THREE.WebGPURenderer, pixels: number): THREE.RenderTarget {
	const target = new THREE.RenderTarget(pixels, pixels, {
		samples: samples(renderer),
		// One pass clears, draws and resolves, so the 4x samples never need to outlive it.
		storeMultisampledColorBuffer: false,
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: THREE.LinearMipmapLinearFilter,
		magFilter: THREE.LinearFilter
	});
	target.texture.name = 'City paving';
	// In three.js r187 WebGL builds mip levels before resolving MSAA into the base level.
	target.texture.mipmapsAutoUpdate = !(renderer.backend instanceof THREE.WebGLBackend);
	return target;
}

function samples(renderer: THREE.WebGPURenderer): number {
	if (renderer.backend instanceof THREE.WebGPUBackend) return 4;
	const context = renderer.getContext();
	if (!(context instanceof WebGL2RenderingContext)) return 0;
	const supported: Int32Array = context.getInternalformatParameter(
		context.RENDERBUFFER,
		context.RGBA8,
		context.SAMPLES
	);
	return supported.includes(4) ? 4 : 0;
}

/** Destination alpha clips each sample to actual cell coverage, including holes and concavities. */
function material(clip: boolean): THREE.MeshBasicNodeMaterial {
	const paint = new THREE.MeshBasicNodeMaterial({
		side: THREE.DoubleSide,
		depthTest: false,
		depthWrite: false,
		toneMapped: false,
		fog: false
	});
	paint.fragmentNode = attribute('paint', 'vec4');
	if (clip) {
		paint.blending = THREE.CustomBlending;
		paint.blendSrc = THREE.DstAlphaFactor;
		paint.blendDst = THREE.ZeroFactor;
	}
	return paint;
}
