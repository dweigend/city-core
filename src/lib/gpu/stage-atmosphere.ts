/** Owns the live stage inputs of one renderer: sun, background, fog and exposure (A8). */

import * as THREE from 'three/webgpu';
import type { Vec3 } from '../sim/ports.ts';
import {
	defaults,
	type LiveStageSpec,
	type StageSpec,
	type SunSpec,
	validateLiveStage,
	validateSun,
	validateSunFields
} from './renderer-options.ts';
import type { SunShadowWindow } from './sun-shadow-window.ts';

/** Resolves the live stage inputs onto one three.js scene and renderer. */
export class StageAtmosphere {
	private inputs: Omit<LiveStageSpec, 'sun'>;
	private sun: SunSpec;

	/** Applies the validated construction stage, whose sun the `shadowWindow` already holds. */
	constructor(
		private readonly scene: THREE.Scene,
		private readonly renderer: Pick<THREE.WebGPURenderer, 'toneMappingExposure'>,
		private readonly shadowWindow: Pick<SunShadowWindow, 'setSun'>,
		stage: StageSpec = {}
	) {
		const { sun = {}, background, fog, exposure } = stage;
		this.sun = mergeSun({}, sun);
		this.inputs = { background, fog: copyFog(fog), exposure };
		this.apply();
	}

	/**
	 * Merges a patch into the current inputs; the stage then equals one constructed with the result.
	 *
	 * @throws RangeError for a construction-only key or an invalid value, before anything changes.
	 */
	set(patch: LiveStageSpec): void {
		validateLiveStage(patch);
		const { sun, ...look } = patch;
		// Only the sun can still fail, against its current pose, so it goes first.
		if (sun !== undefined) this.setSun(sun);
		const next = { ...this.inputs, ...givenFields(look) };
		this.inputs = { ...next, fog: copyFog(next.fog) };
		this.apply();
	}

	/**
	 * Merges a patch into the current sun and re-aims the shadow window.
	 *
	 * @throws RangeError for an invalid value or merged pose, before anything changes.
	 */
	setSun(patch: SunSpec): void {
		validateSunFields(patch);
		const next = mergeSun(this.sun, patch);
		validateSun(next);
		this.shadowWindow.setSun(next);
		this.sun = next;
	}

	private apply(): void {
		const { background = defaults.background, fog = {}, exposure } = this.inputs;
		this.renderer.toneMappingExposure = exposure ?? defaults.exposure;
		this.scene.background = background === null ? null : this.backgroundColor(background);
		if (fog === false) {
			this.scene.fog = null;
			return;
		}
		// Writing into the same fog keeps its uniforms, so lit materials do not recompile.
		const target = this.scene.fog instanceof THREE.Fog ? this.scene.fog : new THREE.Fog(0);
		target.color.setHex(fog.color ?? background ?? defaults.background);
		target.near = fog.near ?? defaults.fogNear;
		target.far = fog.far ?? defaults.fogFar;
		this.scene.fog = target;
	}

	private backgroundColor(hex: number): THREE.Color {
		const { background } = this.scene;
		return (background instanceof THREE.Color ? background : new THREE.Color()).setHex(hex);
	}
}

/**
 * Lays the given fields over `current`. A `position` replaces the angles; a later angle turns that
 * position into angles again, so the other one keeps its direction.
 */
function mergeSun(current: SunSpec, patch: SunSpec): SunSpec {
	const given = givenFields(patch);
	if (given.position) {
		const { azimuth, elevation, ...pose } = { ...current, ...given };
		return { ...pose, position: [...given.position] };
	}
	if (given.azimuth === undefined && given.elevation === undefined) return { ...current, ...given };
	const { position, ...pose } = current;
	return { ...pose, ...(position && anglesOf(position, pose.targetY)), ...given };
}

/** Bearing and elevation of a position as seen from the target on the Y axis. */
function anglesOf([x, y, z]: Vec3, targetY = 0): Pick<SunSpec, 'azimuth' | 'elevation'> {
	return { azimuth: Math.atan2(x, z), elevation: Math.atan2(y - targetY, Math.hypot(x, z)) };
}

/** Drops fields that are explicitly `undefined`, which count as omitted. */
function givenFields<Fields extends object>(patch: Fields): Partial<Fields> {
	const given = Object.entries(patch).filter(([, value]) => value !== undefined);
	return Object.fromEntries(given) as Partial<Fields>;
}

/** Detaches the stored fog from the caller's object, so later edits of it cannot leak in. */
function copyFog(fog: StageSpec['fog']): StageSpec['fog'] {
	return fog ? { ...fog } : fog;
}
