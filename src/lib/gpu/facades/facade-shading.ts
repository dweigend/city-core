/** Contract between `FacadeDraw` and one grammar's TSL materials (A8 cadences). */

import type { Material } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import type { EnvelopeOverrides } from './facade-overrides.ts';

/** Per-placement tone in [0, 1]; a negative value keeps the authored appearance. */
export const INSTANCE_TONE = 'instanceTone';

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
	/** Frame cadence: writes uniforms from authored params and renderer overrides only. */
	track(overrides: Readonly<EnvelopeOverrides>): void;
	/** Idempotently releases both materials. */
	dispose(): void;
}
