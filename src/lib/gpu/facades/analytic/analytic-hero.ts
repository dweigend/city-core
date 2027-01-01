/** Picks the one building that the analytic view draws and owns the lifetime of that view (A8). */

import {
	type Camera,
	type DataArrayTexture,
	PerspectiveCamera,
	type Scene,
	type WebGPURenderer
} from 'three/webgpu';
import type { Envelope } from '../../../sim/envelope/envelope.ts';
import { grammars } from '../../../sim/grammars/index.ts';
import type { AnalyticField, EnvelopeStyle } from '../../envelope-style-options.ts';
import { type AnalyticVerdict, analyticSpec } from './analytic-spec.ts';
import { AnalyticView } from './analytic-view.ts';

/** Verdict with the structural inputs it was derived from; surface params are no part of them. */
interface CachedVerdict {
	/** Last seen params object, whose identity spares the structure key of unchanged frames. */
	readonly params: Envelope['params'];
	readonly structure: unknown;
	readonly inputs: readonly unknown[];
	readonly verdict: AnalyticVerdict;
}

/** Allocates GPU resources on the first analytic frame and releases them in mesh mode. */
export class AnalyticHero {
	private view: AnalyticView | null = null;
	private stage: Scene | null = null;
	private readonly verdicts = new WeakMap<Envelope, CachedVerdict>();
	private reason: string | null = null;

	/** Borrows the finish array from its owner when the first view needs it. */
	constructor(private readonly finish: () => DataArrayTexture) {}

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
			if (Object.keys(node.surfaces).length > 0) {
				reason = 'has own surfaces, which only its mesh shows';
				continue;
			}
			if (node.rotationY !== 0 || node.worldPosition.some((value) => value !== 0)) {
				reason = 'is placed away from the origin, which only its mesh shows';
				continue;
			}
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
		this.view = new AnalyticView(stage, camera, field, this.finish());
		return this.view;
	}

	private verdictOf(node: Envelope, field: AnalyticField): AnalyticVerdict {
		const { volume, params, seed, datum, floorHeight, facade } = node;
		const cached = this.verdicts.get(node);
		const structure = params === cached?.params ? cached.structure : structureOf(node);
		const inputs = [volume, structure, seed, datum, floorHeight, facade, field];
		const known = cached && inputs.every((value, i) => value === cached.inputs[i]);
		const verdict = known ? cached.verdict : analyticSpec(node, field);
		if (!known || params !== cached.params)
			this.verdicts.set(node, { params, structure, inputs, verdict });
		return verdict;
	}
}

/** Key of the params that shape the relief and its proxy, or the params of a foreign grammar. */
function structureOf({ facade, params }: Envelope): unknown {
	return facade === 'brutalist' ? grammars.brutalist.geometryKey(params, 0) : params;
}
