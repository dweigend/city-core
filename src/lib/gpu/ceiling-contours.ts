/** Draws a world-Y ceiling over the Grid's world-XZ rectangle with live TSL uniforms. */

import {
	Break,
	color,
	context,
	Fn,
	float,
	fwidth,
	highpModelViewMatrix,
	If,
	Loop,
	mix,
	smoothstep,
	uniform,
	uniformArray,
	uv,
	varying,
	vec3
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Bounds } from '../sim/grid/planar-geometry.ts';
import { type CeilingOptions, defaultBase, influenceLength } from '../sim/space/ceiling.ts';
import type { SpaceStyleUniforms } from './space-style.ts';

const look = {
	segments: 96,
	interval: 3,
	tint: 0x208694,
	ink: 0xe7fff9,
	fill: 0.19,
	line: 0.64,
	minWidth: 0.0001,
	fadeWidth: 0.002,
	order: 4
} as const;
const initialCapacity = 8;
const bytesPerPin = 4 * Float32Array.BYTES_PER_ELEMENT;
/** Portable uniform-block budget for constructing overlays without a renderer. */
export const headlessUniformBytes = 16 * 1024;
const influenceLengthSquared = influenceLength ** 2;

/** Reads the active backend's per-block uniform limit. */
export function ceilingUniformBytes(renderer: THREE.WebGPURenderer): number {
	const backend = renderer.backend as { capabilities?: { getUniformBufferLimit(): number } };
	return backend.capabilities?.getUniformBufferLimit() ?? headlessUniformBytes;
}

/** Uses uniforms for drag and extent edits. Material capacity grows only when required. */
export class CeilingContours {
	readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial>;
	private readonly base = uniform(defaultBase);
	private readonly count = uniform(0, 'int');
	private readonly extent = uniform(new THREE.Vector4());
	private pins: ReturnType<typeof allocatePins>;
	private profile?: Required<CeilingOptions>;
	private bounds?: Bounds;
	private disposed = false;
	private readonly maxPins: number;

	/** Allocates the tessellated rectangle and a uniform array within the backend budget. */
	constructor(
		private readonly style: SpaceStyleUniforms,
		uniformBytes: number
	) {
		this.maxPins = Math.floor(uniformBytes / bytesPerPin);
		if (this.maxPins < 1)
			throw new RangeError('Space ceiling contours require one uniform pin slot');
		this.pins = allocatePins(Math.min(initialCapacity, this.maxPins));
		const geometry = new THREE.PlaneGeometry(1, 1, look.segments, look.segments);
		this.mesh = new THREE.Mesh(geometry, this.material());
		this.mesh.name = 'Space ceiling contours';
		this.mesh.frustumCulled = false;
		this.mesh.renderOrder = look.order;
		this.mesh.visible = false;
	}

	/** Uploads changed field and extent uniforms before showing this draw. */
	update(profile: Required<CeilingOptions>, bounds: Bounds): void {
		if (this.profile !== profile) this.setProfile(profile);
		if (this.bounds !== bounds) {
			this.extent.value.set(...bounds.min, ...bounds.max);
			this.bounds = bounds;
		}
		this.mesh.visible = true;
	}

	/** Hides the draw and releases the reference to the last profile. */
	hide(): void {
		this.mesh.visible = false;
		this.profile = undefined;
	}

	/** Detaches the draw and releases its buffers and current material. Safe to repeat. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.hide();
		this.mesh.removeFromParent();
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}

	private setProfile(profile: Required<CeilingOptions>): void {
		const { base, points } = profile;
		if (points.length > this.maxPins)
			throw new RangeError(
				`Space ceiling contours support ${this.maxPins} points on this backend (received ${points.length})`
			);
		if (!fitsFloat32(base) || points.some((point) => !point.every(fitsFloat32)))
			throw new RangeError('Space ceiling contour coordinates and base must fit finite float32');
		if (points.length > this.pins.positions.length) {
			const growth = Math.max(points.length, 2 * this.pins.positions.length);
			this.pins = allocatePins(Math.min(this.maxPins, growth));
			this.mesh.material.dispose();
			this.mesh.material = this.material();
		}
		this.base.value = base;
		this.count.value = points.length;
		points.forEach((point, i) => {
			this.pins.positions[i].set(...point);
		});
		this.profile = profile;
	}

	private material(): THREE.MeshBasicNodeMaterial {
		const worldXZ = mix(this.extent.xy, this.extent.zw, uv());
		const height = fieldHeight(worldXZ, this.base, this.count, this.pins.node);
		const material = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			fog: false
		});
		// The overlay owns identity transforms. These positions are already in world meters.
		material.positionNode = vec3(worldXZ.x, height, worldXZ.y);
		material.contextNode = context({ modelViewMatrix: highpModelViewMatrix });
		material.maskNode = this.style.sectionMask();
		const level = varying(height).div(look.interval);
		const distance = level.add(0.5).fract().sub(0.5).abs();
		const rate = fwidth(level);
		const line = smoothstep(0, rate.max(look.minWidth), distance)
			.oneMinus()
			.mul(smoothstep(0, look.fadeWidth, rate));
		material.colorNode = mix(color(look.tint), color(look.ink), line);
		material.opacityNode = line.mul(look.line).add(look.fill);
		return material;
	}
}

function allocatePins(capacity: number) {
	const positions = Array.from({ length: capacity }, () => new THREE.Vector3());
	return { positions, node: uniformArray<'vec3'>(positions, 'vec3') };
}

function fieldHeight(
	worldXZ: THREE.Node<'vec2'>,
	base: THREE.UniformNode<'float'>,
	count: THREE.UniformNode<'int'>,
	pins: ReturnType<typeof allocatePins>['node']
): THREE.Node<'float'> {
	return Fn(() => {
		const mean = base.toVar();
		const logTotal = float(0).toVar();
		Loop(count, ({ i }) => {
			const pin = pins.element(i);
			const delta = worldXZ.sub(pin.xz);
			const distance = delta.dot(delta).div(influenceLengthSquared).toVar();
			If(distance.equal(0), () => {
				mean.assign(pin.y);
				Break();
			});
			const logWeight = distance.log().negate().sub(distance.add(1).log()).toVar();
			const larger = logTotal.max(logWeight).toVar();
			const relative = logWeight.sub(larger).exp().toVar();
			const total = logTotal.sub(larger).exp().add(relative).toVar();
			mean.assign(mix(mean, pin.y, relative.div(total)));
			logTotal.assign(larger.add(total.log()));
		});
		return mean;
	})();
}

function fitsFloat32(value: number): boolean {
	return Number.isFinite(Math.fround(value));
}
