/** Picks the one building that the analytic view draws and owns the lifetime of that view (A8). */

import { type Camera, PerspectiveCamera, type Scene, type WebGPURenderer } from 'three/webgpu';
import type { Envelope } from '../../../sim/envelope/envelope.ts';
import {
	type AnalyticField,
	type AnalyticVerdict,
	analyticSpec
} from '../../../sim/grammars/brutalist/core/analytic-spec.ts';
import type { EnvelopeStyle } from '../../envelope-style-options.ts';
import { AnalyticView } from './analytic-view.ts';

/** Verdict with the immutable Envelope inputs and the field it was derived from. */
interface CachedVerdict {
	readonly inputs: readonly unknown[];
	readonly verdict: AnalyticVerdict;
}

/** Allocates GPU resources on the first analytic frame and releases them in mesh mode. */
export class AnalyticHero {
	private view: AnalyticView | null = null;
	private stage: Scene | null = null;
	private readonly verdicts = new WeakMap<Envelope, CachedVerdict>();
	private reason: string | null = null;

	/** Why the last frame fell back to the mesh, or null while the analytic view draws or is off. */
	get fallback(): string | null {
		return this.reason;
	}

	/**
	 * Frame cadence: returns the building whose mesh the caller must hide, or null for none. The
	 * first supported building in scene order wins.
	 */
	track(
		stage: Scene | null,
		nodes: Iterable<Envelope>,
		style: Readonly<EnvelopeStyle>,
		camera: Camera
	): Envelope | null {
		if (style.view === 'mesh' || !stage) return this.rest(null);
		if (!(camera instanceof PerspectiveCamera)) return this.rest('needs a perspective camera');
		let reason = 'needs an Envelope outside of an EnvelopeSet';
		for (const node of nodes) {
			const verdict = this.verdictOf(node, style.analyticField);
			if ('spec' in verdict) {
				const view = this.viewFor(stage, style.analyticField, camera);
				view.sync(node, verdict.spec);
				view.show(style.visible && style.parts);
				this.reason = null;
				return node;
			}
			reason = verdict.reason;
		}
		return this.rest(reason);
	}

	/** Marches the visible hull into its own target; a no-op while no building is analytic. */
	render(renderer: WebGPURenderer, camera: Camera): void {
		this.view?.render(renderer, camera);
	}

	/** Idempotently releases the view. The next analytic frame builds a new one. */
	dispose(): void {
		this.view?.dispose();
		this.view = null;
		this.stage = null;
	}

	private rest(reason: string | null): null {
		this.reason = reason;
		this.dispose();
		return null;
	}

	private viewFor(stage: Scene, field: AnalyticField, camera: Camera): AnalyticView {
		if (this.view?.field === field && this.stage === stage) return this.view;
		this.dispose();
		this.stage = stage;
		this.view = new AnalyticView(stage, camera, field);
		return this.view;
	}

	private verdictOf(node: Envelope, field: AnalyticField): AnalyticVerdict {
		const { volume, params, seed, datum, floorHeight, facade } = node;
		const inputs = [volume, params, seed, datum, floorHeight, facade, field];
		const cached = this.verdicts.get(node);
		if (cached && inputs.every((value, i) => value === cached.inputs[i])) return cached.verdict;
		const verdict = analyticSpec(node, field);
		this.verdicts.set(node, { inputs, verdict });
		return verdict;
	}
}
