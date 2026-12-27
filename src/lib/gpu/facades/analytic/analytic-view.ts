/** Draws one eligible Brutalist building as a marched box in its own capped-resolution pass. */

import {
	BackSide,
	Box3,
	BoxGeometry,
	BufferGeometry,
	type Camera,
	DirectionalLight,
	Layers,
	Light,
	Mesh,
	MeshBasicNodeMaterial,
	NodeFrame,
	PassNode,
	type PerspectiveCamera,
	type Scene,
	Vector2,
	Vector3,
	type WebGPURenderer
} from 'three/webgpu';
import type { Envelope } from '../../../sim/envelope/envelope.ts';
import type { EnvelopeAttributes } from '../../../sim/envelope/envelope-scope.ts';
import type {
	AnalyticField,
	AnalyticSpec
} from '../../../sim/grammars/brutalist/core/analytic-spec.ts';
import { type BrutalistParams, grammars } from '../../../sim/grammars/index.ts';
import { SHADOW_CASTER_LAYER } from '../../envelope-set-shadow.ts';
import { createBrutalistFinish } from '../brutalist-finish.ts';
import { createCompositeMaterial } from './analytic-composite.ts';
import { AnalyticInputs, type SurfaceOverrides } from './analytic-inputs.ts';
import { createReliefMaterial } from './analytic-material.ts';
import { writeShadowProxy } from './analytic-proxy.ts';

/** Only the analytic pass sees this layer. */
const ANALYTIC_LAYER = 2;
/** Marched pixels per frame per field. The cap bounds the fill cost at every canvas size. */
const PIXEL_CAP: Readonly<Record<AnalyticField, number>> = {
	fillet: 0.4e6,
	menger: 0.4e6,
	twist: 0.3e6
};

/** Owns the hull, its pass, the composite and the mesh shadow proxy of the active building. */
export class AnalyticView {
	private readonly inputs = new AnalyticInputs();
	private readonly finish = createBrutalistFinish();
	private readonly geometry = new BoxGeometry();
	private readonly hull: Mesh;
	private readonly composite: Mesh;
	private readonly proxy: Mesh;
	private readonly pass: PassNode;
	private readonly frame = new NodeFrame();
	private readonly size = new Vector2();
	private readonly direction = new Vector3();
	private readonly lights: readonly Light[];
	private source?: AnalyticSpec;
	private params?: EnvelopeAttributes;
	private design: BrutalistParams = grammars.brutalist.defaults;
	private disposed = false;

	/** Compiles nothing yet: the programs of `field` build on the first visible frame. */
	constructor(
		private readonly stage: Scene,
		camera: Camera,
		readonly field: AnalyticField
	) {
		this.pass = new PassNode(PassNode.COLOR, stage, camera, { samples: 0 });
		const layers = new Layers();
		layers.set(ANALYTIC_LAYER);
		this.pass.setLayers(layers);
		this.pass.name = 'analytic-pass';
		const { texture: color, depthTexture: depth } = this.pass.renderTarget;
		if (!depth) throw new Error('The analytic pass needs a depth texture');
		this.hull = new Mesh(this.geometry, createReliefMaterial(field, this.inputs, this.finish));
		this.hull.layers.set(ANALYTIC_LAYER);
		this.hull.receiveShadow = true;
		this.composite = new Mesh(this.geometry, createCompositeMaterial({ color, depth }));
		this.proxy = new Mesh(
			new BufferGeometry(),
			new MeshBasicNodeMaterial({ shadowSide: BackSide })
		);
		this.proxy.layers.set(SHADOW_CASTER_LAYER);
		this.proxy.castShadow = true;
		this.lights = stage
			.getObjectsByProperty('isLight', true)
			.filter((node) => node instanceof Light);
		for (const light of this.lights) light.layers.enable(ANALYTIC_LAYER);
		stage.add(this.hull, this.composite, this.proxy);
	}

	/**
	 * Frame cadence: writes the surface uniforms from authored values and `overrides`. Box and proxy
	 * are rebuilt only when `spec` is a new object.
	 */
	sync(node: Envelope, spec: AnalyticSpec, overrides: SurfaceOverrides): void {
		if (spec !== this.source) this.rebuild(node, spec);
		if (node.params !== this.params) this.design = grammars.brutalist.extract(node.params);
		this.params = node.params;
		this.inputs.writeSurface(this.design, overrides, node.floorHeight);
	}

	/** Frame cadence: shows the building or keeps its programs for the next visible frame. */
	show(visible: boolean): void {
		this.hull.visible = this.composite.visible = this.proxy.visible = visible;
	}

	/** Frame cadence: marches the hull before the main pass samples it. */
	render(renderer: WebGPURenderer, camera: Camera): void {
		if (!this.hull.visible) return;
		const { width, height } = renderer.getDrawingBufferSize(this.size);
		const scale = Math.min(1, Math.sqrt(PIXEL_CAP[this.field] / (width * height)));
		const lens = (camera as PerspectiveCamera).projectionMatrix.elements[5];
		this.inputs.track(2 / (lens * height * scale), this.sunDirection());
		this.pass.camera = camera;
		this.pass.setResolutionScale(scale);
		this.frame.renderer = renderer;
		this.pass.updateBefore(this.frame);
	}

	/** Idempotently detaches the view and releases its programs, targets and buffers. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		for (const light of this.lights) light.layers.disable(ANALYTIC_LAYER);
		this.stage.remove(this.hull, this.composite, this.proxy);
		for (const { material } of [this.hull, this.composite, this.proxy])
			for (const item of [material].flat()) item.dispose();
		this.proxy.geometry.dispose();
		this.geometry.dispose();
		this.finish.dispose();
		this.pass.dispose();
	}

	private rebuild(node: Envelope, spec: AnalyticSpec): void {
		this.inputs.writeRelief(spec);
		const box = new BoxGeometry(...spec.size).translate(...spec.center);
		this.geometry.dispose();
		this.geometry.copy(box);
		writeShadowProxy(this.proxy.geometry, this.field, node, spec);
		this.proxy.geometry.boundingBox = new Box3().setFromArray(box.getAttribute('position').array);
		this.source = spec;
	}

	private sunDirection(): Vector3 {
		const sun = this.lights.find((light) => light instanceof DirectionalLight && light.castShadow);
		if (!(sun instanceof DirectionalLight)) return this.direction.set(0, 1, 0);
		return this.direction.copy(sun.position).sub(sun.target.position).normalize();
	}
}
