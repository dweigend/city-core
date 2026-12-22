/** One indexed Spectrum draw per Envelope. Chroma changes only a live TSL uniform (A8). */

import {
	attribute,
	mix,
	mx_noise_float,
	positionLocal,
	select,
	smoothstep,
	uniform,
	varying,
	vec3
} from 'three/tsl';
import {
	BufferAttribute,
	BufferGeometry,
	Color,
	Mesh,
	MeshStandardNodeMaterial,
	type Node,
	Sphere,
	StaticDrawUsage,
	Vector4
} from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import { prepareCellContexts } from '../sim/grammars/spectrum/spectrum-clearance.ts';
import {
	createSpectrumBuffers,
	writeSpectrumGeometry
} from '../sim/grammars/spectrum/spectrum-geometry.ts';
import type { SpectrumParams } from '../sim/grammars/spectrum/spectrum-params.ts';
import { extractSpectrum, SPECTRUM_SCHEMA } from '../sim/grammars/spectrum/spectrum-schema.ts';
import {
	type CellContext,
	DRIFT_PACK_SCALE,
	LINING_PACK_SCALE,
	MINERAL_COUNT
} from '../sim/grammars/spectrum/spectrum-types.ts';
import { volumeBounds } from './envelope-mass-geometry.ts';

const CONCRETE = linear(0xbebbb3);
const LIMESTONE = linear(0xe7e2d8);
const SLATE = linear(0x3d5472);
const CHARCOAL = linear(0x1c2129);
const TERRACOTTA = linear(0xc84939);
const MINERALS = [0xc26e53, 0xd4ae58, 0x7d95a8, 0x8da184, 0xcfa397].map(linear);
const STRUCTURE = (Object.keys(SPECTRUM_SCHEMA.parameters) as (keyof SpectrumParams)[]).filter(
	(key) => SPECTRUM_SCHEMA.parameters[key].cadence !== 'uniform'
);

/** Retains cell contexts across pose edits and GPU storage across layout edits. */
export class EnvelopeSpectrumDraw {
	readonly uChroma = uniform(0);
	private readonly uFlags = uniform(new Vector4());
	private readonly uGap = uniform(0);
	private readonly geometry = new BufferGeometry<Record<string, BufferAttribute>>();
	private readonly material = new MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.02 });
	readonly mesh = new Mesh(this.geometry, this.material);
	private buffers = createSpectrumBuffers(0);
	private capacity = 0;
	private contexts: readonly CellContext[] = [];
	private seed?: number;
	private params?: Readonly<SpectrumParams>;
	private disposed = false;

	/** Binds the material once for the lifetime of the mesh. */
	constructor() {
		this.mesh.castShadow = this.mesh.receiveShadow = true;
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
			this.geometry.boundingSphere = this.geometry.boundingBox.getBoundingSphere(new Sphere());
		}
		if (scopes.length > this.capacity) this.grow(scopes.length);
		this.uFlags.value.set(next.relief, next.variation, next.round, next.hollow);
		this.uGap.value = next.gap;
		const { vertexCount, indexCount } = writeSpectrumGeometry(this.contexts, next, this.buffers);
		for (const attr of Object.values(this.geometry.attributes)) upload(attr, vertexCount);
		if (this.geometry.index) upload(this.geometry.index, indexCount);
		this.geometry.setDrawRange(0, indexCount);
		return layout;
	}

	/** Releases the mesh, material and geometry exactly once. */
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
		const { positions, normals, toneMeta, cellMeta, indices } = this.buffers;
		this.geometry.setAttribute('position', buffer(positions, 3));
		this.geometry.setAttribute('normal', buffer(normals, 3));
		this.geometry.setAttribute('spectrumTone', buffer(toneMeta, 4));
		this.geometry.setAttribute('spectrumCell', buffer(cellMeta, 4));
		this.geometry.setIndex(buffer(indices, 1));
	}
}

function buffer(array: Float32Array | Uint32Array, size: number): BufferAttribute {
	return new BufferAttribute(array, size).setUsage(StaticDrawUsage);
}

function upload(attr: BufferAttribute, count: number): void {
	attr.clearUpdateRanges();
	attr.addUpdateRange(0, count * attr.itemSize);
	attr.needsUpdate = true;
}

function sameCell(scope: Scope, last: Scope): boolean {
	return (
		scope.key === last.key &&
		scope.profile === last.profile &&
		scope.context.edgeIndex === last.context.edgeIndex &&
		scope.u.every((v, i) => v === last.u[i]) &&
		scope.v.every((v, i) => v === last.v[i]) &&
		scope.w.every((v, i) => v === last.w[i]) &&
		scope.topSpan === last.topSpan &&
		scope.topOffset === last.topOffset &&
		scope.origin.every((v, i) => v === last.origin[i]) &&
		scope.size.every((v, i) => v === last.size[i])
	);
}

function linear(hex: number) {
	return vec3(...new Color(hex).toArray());
}

function mineralTint(index: Node<'float'>) {
	let tint: Node<'vec3'> = MINERALS[0];
	for (let i = 1; i < MINERAL_COUNT; i++) {
		tint = select(index.greaterThan(i - 0.5), MINERALS[i], tint);
	}
	return tint;
}

function spectrumColor(chroma: Node<'float'>, flags: Node<'vec4'>, gap: Node<'float'>) {
	const tone = attribute('spectrumTone', 'vec4');
	const cell = varying(attribute('spectrumCell', 'vec4')).setInterpolation('flat');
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
	const drift = mix(0.96, 1.04, cell.w.floor().div(DRIFT_PACK_SCALE));
	const base = mix(CONCRETE.mul(drift), LIMESTONE, smoothstep(0.12, 0.78, chroma));
	const face = mix(mix(base, mineral, accent.mul(cell.y)), LIMESTONE, carved);
	const mounted = smoothstep(0.25, 0.38, relief).mul(smoothstep(0.05, 0.08, gap));
	const frame = mix(face, LIMESTONE, mounted.mul(0.68));
	const cove = mix(face, SLATE, tone.y.mul(smoothstep(0.25, 0.78, chroma)));
	const surface = mix(cove, frame, tone.x).mul(tone.z);
	const disc = carved.mul(smoothstep(0.2, 0.7, chroma)).mul(0.55);
	const lining = mix(0.96, 1.04, cell.w.fract().div(LINING_PACK_SCALE));
	const cap = mix(CHARCOAL, mineral, disc).mul(lining);
	const grain = mx_noise_float(positionLocal.mul(12)).mul(0.03).clamp(-0.03, 0.03).add(1);
	return mix(surface, cap, tone.w).mul(grain);
}
