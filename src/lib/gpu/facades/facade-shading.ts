/** Contract between `FacadeDraw` and one grammar's TSL materials (A8), and their shared channels. */

import { attribute, property } from 'three/tsl';
import {
	type DataArrayTexture,
	FrontSide,
	type Material,
	MeshStandardNodeMaterial,
	type Node
} from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import type { MaterialRole } from '../../sim/grammars/index.ts';
import type { ShadowReceiver } from '../shadow-receiver.ts';
import type { EnvelopeOverrides } from './facade-overrides.ts';

/** Per-placement tone in [0, 1]; a negative value keeps the authored appearance. */
export const INSTANCE_TONE = 'instanceTone';

/** `(role, ...)` of every vertex; the mesh writer of each grammar defines `yzw` per role. */
export const meta = attribute<'vec4'>('matMeta', 'vec4');

/** Renderer resources a facade may use when creating materials. */
export interface FacadeShadingContext {
	/** Live orthographic shadow lookup for contact at the surface. */
	readonly shadowReceiver: ShadowReceiver;
	/** Borrows the shared Brutalist finish array; without it each shading owns one. */
	readonly brutalistFinish?: () => DataArrayTexture;
}

/** Opaque and glass materials of one facade draw with their live uniforms. */
export interface FacadeShading {
	/** Material of the opaque relief stream. */
	readonly opaque: Material;
	/** Optional cheaper material for flat procedural LOD 2 batches. */
	readonly distant?: Material;
	/** Material of the glazing stream. */
	readonly glass: Material;
	/**
	 * Scene cadence: reads the authored grammar params and optional shading seed of the Envelope.
	 *
	 * @throws RangeError when a present param violates the grammar contract.
	 */
	setValues(params: EnvelopeAttributes, seed?: number): void;
	/**
	 * Scene cadence: writes the authored finishes, keyed by the surface roles of the grammar, as
	 * uniforms. An empty map restores the grammar's own look.
	 */
	setSurfaces(surfaces: Palette): void;
	/**
	 * Frame cadence: writes uniforms from authored params and renderer overrides only. Instanced
	 * draws also pass the renderer `palette`, which only bare volumes read.
	 */
	track(overrides: Readonly<EnvelopeOverrides>, palette?: Palette): void;
	/** Idempotently releases every material. */
	dispose(): void;
}

/** Assignable shader properties by name. */
type Channels = Readonly<Record<string, Node<'vec3'> | Node<'float'>>>;

/** Opaque material whose branches all write the same physical channels before lighting runs. */
export function createChannelMaterial() {
	const material = new MeshStandardNodeMaterial({ side: FrontSide });
	const [color, emission] = [property('vec3'), property('vec3')];
	const [roughness, metalness] = [property('float'), property('float')];
	material.emissiveNode = emission;
	material.roughnessNode = roughness;
	material.metalnessNode = metalness;
	return { material, channels: { color, emission, roughness, metalness } };
}

/** Assigns a subset of the channels of one fragment. */
export function write(channels: Channels, values: Readonly<Record<string, Node | number>>): void {
	for (const [name, value] of Object.entries(values)) channels[name].assign(value);
}

/** True where the interpolated `value` carries an integer code. */
export function isCode(value: Node<'float'>, code: number): Node<'bool'> {
	return value.sub(code).abs().lessThan(0.5);
}

/** True on the surfaces of one material slot. */
export function isRole(role: MaterialRole): Node<'bool'> {
	return isCode(meta.x, role);
}
