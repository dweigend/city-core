/** One indexed Spectrum draw per Envelope. Chroma changes only a live TSL uniform (A8). */

import * as tsl from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import { prepareCellContexts } from '../sim/grammars/spectrum/spectrum-clearance.ts';
import {
	createSpectrumBuffers,
	writeSpectrumGeometry
} from '../sim/grammars/spectrum/spectrum-geometry.ts';
import type { SpectrumParams } from '../sim/grammars/spectrum/spectrum-params.ts';
import { extractSpectrum, SPECTRUM_SCHEMA } from '../sim/grammars/spectrum/spectrum-schema.ts';
import * as types from '../sim/grammars/spectrum/spectrum-types.ts';
import { volumeBounds } from './envelope-mass-geometry.ts';
import { upload } from './facades/facade-stream.ts';
import type { ShadowReceiver } from './shadow-receiver.ts';

const { attribute, mix, smoothstep, uniform } = tsl;
type Scalar = THREE.Node<'float'>;

const CONCRETE = linear(0xbebbb3);
const LIMESTONE = linear(0xe7e2d8);
const SLATE = linear(0x3d5472);
const CHARCOAL = linear(0x1c2129);
const TERRACOTTA = linear(0xc84939);
const MINERALS = [0xc26e53, 0xd4ae58, 0x7d95a8, 0x8da184, 0xcfa397].map(linear);
const STRUCTURE = (Object.keys(SPECTRUM_SCHEMA.parameters) as (keyof SpectrumParams)[]).filter(
	(key) => SPECTRUM_SCHEMA.parameters[key].cadence !== 'uniform'
);
/** Shader attributes with their `SpectrumBuffers` stream and size. */
const ATTRIBUTES = [
	['position', 'positions', 3],
	['normal', 'normals', 3],
	['spectrumTone', 'toneMeta', 4],
	['spectrumCell', 'cellMeta', 4]
] as const;
/** Scope fields that place a cell, besides its wall edge. */
const CELL_KEYS = ['key', 'profile', 'topSpan', 'topOffset'] as const;
const CELL_VECTORS = ['origin', 'size', 'u', 'v', 'w'] as const;

/** Retains cell contexts across pose edits and GPU storage across layout edits. */
export class EnvelopeSpectrumDraw {
	readonly uChroma = uniform(0);
	private readonly uFlags = uniform(new THREE.Vector4());
	private readonly uGap = uniform(0);
	private readonly geometry = new THREE.BufferGeometry<Record<string, THREE.BufferAttribute>>();
	private readonly material = new THREE.MeshStandardNodeMaterial({
		roughness: 0.88,
		metalness: 0.02
	});
	readonly mesh = new THREE.Mesh(this.geometry, this.material);
	private buffers = createSpectrumBuffers(0);
	private capacity = 0;
	private contexts: readonly types.CellContext[] = [];
	private seed?: number;
	private params?: Readonly<SpectrumParams>;
	private disposed = false;

	/** Binds the material and its live shadow lookup once for the lifetime of the mesh. */
	constructor(receiver: ShadowReceiver) {
		this.mesh.castShadow = this.mesh.receiveShadow = true;
		this.material.receivedShadowPositionNode = receiver.positionNode();
		this.material.colorNode = spectrumColor(this.uChroma, this.uFlags, this.uGap);
	}

	/** Authored color restored when the renderer override is cleared. */
	get nodeChroma(): number {
		return this.params?.chroma ?? 0;
	}

	/** Writes only active prefixes on structural changes. Returns whether the layout changed. */
	update(node: Envelope, scopes: readonly Scope[]): boolean {
		const next = extractSpectrum(node.params);
		const layout =
			scopes.length !== this.contexts.length ||
			scopes.some((scope, i) => !sameCell(scope, this.contexts[i].scope));
		const refresh = layout || this.seed !== node.seed;
		const rebuild = refresh || STRUCTURE.some((key) => next[key] !== this.params?.[key]);
		this.params = next;
		this.uChroma.value = next.chroma;
		if (!rebuild) return false;
		if (refresh) {
			this.seed = node.seed;
			this.contexts = prepareCellContexts(scopes, node.seed);
			this.geometry.boundingBox = volumeBounds(node.volume).expandByScalar(2.6);
			this.geometry.boundingSphere = this.geometry.boundingBox.getBoundingSphere(
				new THREE.Sphere()
			);
		}
		if (scopes.length > this.capacity) this.grow(scopes.length);
		this.uFlags.value.set(next.relief, next.variation, next.round, next.hollow);
		this.uGap.value = next.gap;
		const { vertexCount, indexCount } = writeSpectrumGeometry(this.contexts, next, this.buffers);
		for (const attr of Object.values(this.geometry.attributes)) {
			upload(attr, vertexCount * attr.itemSize);
		}
		if (this.geometry.index) upload(this.geometry.index, indexCount);
		this.geometry.setDrawRange(0, indexCount);
		return layout;
	}

	/** Detaches the mesh and releases its GPU resources; repeated calls are harmless. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.mesh.removeFromParent();
		this.mesh.dispose();
		this.geometry.dispose();
		this.material.dispose();
	}

	private grow(count: number): void {
		if (this.capacity) this.geometry.dispose();
		this.capacity = Math.max(count, Math.ceil(this.capacity * 1.5));
		this.buffers = createSpectrumBuffers(this.capacity);
		for (const [name, stream, size] of ATTRIBUTES) {
			this.geometry.setAttribute(name, new THREE.BufferAttribute(this.buffers[stream], size));
		}
		this.geometry.setIndex(new THREE.BufferAttribute(this.buffers.indices, 1));
	}
}

function sameCell(scope: Scope, last: Scope): boolean {
	return (
		scope.context.edgeIndex === last.context.edgeIndex &&
		CELL_KEYS.every((key) => scope[key] === last[key]) &&
		CELL_VECTORS.every((key) => scope[key].every((value, i) => value === last[key][i]))
	);
}

function linear(hex: number): THREE.Node<'vec3'> {
	return tsl.vec3(...new THREE.Color(hex).toArray());
}

/** Selects one of `MINERAL_COUNT` tints by its interpolated index. */
function mineralTint(index: Scalar): THREE.Node<'vec3'> {
	const pick = (tint: THREE.Node<'vec3'>, mineral: THREE.Node<'vec3'>, i: number) =>
		tsl.select(index.greaterThan(i - 0.5), mineral, tint);
	return MINERALS.slice(0, types.MINERAL_COUNT).reduce(pick);
}

function spectrumColor(chroma: Scalar, flags: THREE.Node<'vec4'>, gap: Scalar) {
	const tone = attribute('spectrumTone', 'vec4');
	const cell = tsl.varying(attribute('spectrumCell', 'vec4')).setInterpolation('flat');
	const { x: relief, y: variation, z: round, w: hollow } = flags;
	const threshold = chroma.mul(0.82);
	const mixed = smoothstep(threshold.sub(0.08), threshold.add(0.06), cell.x).oneMinus();
	const coordinated = smoothstep(0.5, 0.8, chroma)
		.mul(smoothstep(0.25, 0.65, relief))
		.mul(smoothstep(0.12, 0.34, variation).oneMinus());
	const accent = mix(mixed, 1, coordinated).mul(smoothstep(0.14, 0.55, chroma));
	const carved = smoothstep(0.25, 0.9, round)
		.mul(smoothstep(0, 0.18, relief.negate()))
		.mul(smoothstep(0.35, 0.65, hollow));
	const mineral = mix(mineralTint(cell.z), TERRACOTTA, coordinated);
	const drift = mix(0.96, 1.04, cell.w.floor().div(types.DRIFT_PACK_SCALE));
	const base = mix(CONCRETE.mul(drift), LIMESTONE, smoothstep(0.12, 0.78, chroma));
	const face = mix(mix(base, mineral, accent.mul(cell.y)), LIMESTONE, carved);
	const mounted = smoothstep(0.25, 0.38, relief).mul(smoothstep(0.05, 0.08, gap));
	const frame = mix(face, LIMESTONE, mounted.mul(0.68));
	const cove = mix(face, SLATE, tone.y.mul(smoothstep(0.25, 0.78, chroma)));
	const surface = mix(cove, frame, tone.x).mul(tone.z);
	const disc = carved.mul(smoothstep(0.2, 0.7, chroma)).mul(0.55);
	const lining = mix(0.96, 1.04, cell.w.fract().div(types.LINING_PACK_SCALE));
	const cap = mix(CHARCOAL, mineral, disc).mul(lining);
	const grain = tsl.mx_noise_float(tsl.positionLocal.mul(12)).mul(0.03).clamp(-0.03, 0.03).add(1);
	return mix(surface, cap, tone.w).mul(grain);
}
