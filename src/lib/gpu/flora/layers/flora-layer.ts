/** Contract between the Flora overlay and its layers, and the instance budget of each draw. */

import type { Group, WebGPURenderer } from 'three/webgpu';
import type { FloraPlan } from '../../../sim/flora/flora-plan.ts';
import type { WindField } from '../../../sim/flora/physics/wind-field.ts';
import type { FloraLook, FloraUniforms } from '../flora-uniforms.ts';

/** What every layer shares with the overlay. */
export interface FloraContext {
	/** Attached to the stage at the world origin. */
	readonly group: Group;
	readonly uniforms: FloraUniforms;
	readonly isWebGpu: boolean;
}

/** One family of draws. */
export interface FloraLayer {
	/** Structure cadence: uploads the layer when its part of the plan has a new identity. */
	sync(plan: FloraPlan): void;
	/** Frame cadence: advances physics and skips uploads while everything rests. */
	step?(renderer: WebGPURenderer, seconds: number, wind: WindField): void;
	/** Uniform cadence: skips draws or instances that show nothing in the current look. */
	track?(look: FloraLook): void;
	/** Releases all resources. Repeated calls are harmless. */
	dispose(): void;
}

/**
 * Most instances per draw. A huge scene keeps its first plants: parents always come before their
 * branches, so a capped plan stays connected.
 */
export const INSTANCE_BUDGET = {
	hanging: 12_000,
	climbing: 24_000,
	tussocks: 24_000,
	cushions: 24_000,
	stems: 24_000,
	branches: 24_000,
	pioneers: 40_000,
	clusters: 24_000,
	streaks: 4_096,
	cisterns: 1_024
} as const;
