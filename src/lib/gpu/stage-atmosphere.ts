/** Owns the live stage inputs of one renderer: background, fog and exposure (A8). */

import * as THREE from 'three/webgpu';
import {
	defaults,
	type LiveStageSpec,
	type StageSpec,
	validateLiveStage
} from './renderer-options.ts';

/** Resolves the live stage inputs onto one three.js scene and renderer. */
export class StageAtmosphere {
	private inputs: LiveStageSpec;

	/** Applies the validated construction stage. */
	constructor(
		private readonly scene: THREE.Scene,
		private readonly renderer: Pick<THREE.WebGPURenderer, 'toneMappingExposure'>,
		stage: StageSpec = {}
	) {
		const { background, fog, exposure } = stage;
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
		const given = Object.entries(patch).filter(([, value]) => value !== undefined);
		const next: LiveStageSpec = { ...this.inputs, ...Object.fromEntries(given) };
		this.inputs = { ...next, fog: copyFog(next.fog) };
		this.apply();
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

/** Detaches the stored fog from the caller's object, so later edits of it cannot leak in. */
function copyFog(fog: StageSpec['fog']): StageSpec['fog'] {
	return fog ? { ...fog } : fog;
}
