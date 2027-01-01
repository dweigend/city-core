/** Owns the headless scene seed and clock, with serialization for scene inputs. */

import { CityNode, type CityNodeJSON, type CityNodeOptions, defineKind } from './city-node.ts';
import { hashSeed, resolveSeed, defaults as rngDefaults } from './seeded-random.ts';
import { type ValueSchema, validateNumber, validatePatch } from './value-validation.ts';

export interface CitySceneOptions extends CityNodeOptions {
	/** Unsigned 32-bit seed. "random" draws once when applied. */
	readonly seed?: number | 'random';
	/** Playback interval in milliseconds, in [16, 60000]. */
	readonly tickMs?: number;
}

export interface CitySceneJSON extends CityNodeJSON {
	readonly kind: 'CityScene';
	/** Resolved seed, including any scene rerolls. */
	readonly seed: number;
	readonly tickMs: number;
	/** Always present, even for an empty scene. */
	readonly children: readonly CityNodeJSON[];
}

export const defaults = {
	seed: rngDefaults.seed,
	tickMs: 1000,
	minTickMs: 16,
	maxTickMs: 60000,
	name: ''
} as const;

/** Root of a deterministic simulation with optional wall-clock playback. */
export class CityScene extends CityNode {
	private tickInterval: number;
	private stepCount = 0;
	private revisionCount = 0;
	private timer: ReturnType<typeof setInterval> | null = null;

	/** Creates a paused scene at step zero. Invalid inputs throw RangeError. */
	constructor(options: CitySceneOptions = {}) {
		validatePatch(options, SCENE_SCHEMA, KIND);
		super(options, KIND);
		this.ownSeed = resolveSeed(options.seed);
		this.tickInterval =
			options.tickMs === undefined
				? defaults.tickMs
				: validateNumber('tickMs', options.tickMs, SCENE_SCHEMA.tickMs);
	}

	override get seed(): number {
		return this.ownSeed;
	}

	get tickMs(): number {
		return this.tickInterval;
	}

	/** Whole ticks elapsed since construction or reset. */
	get step(): number {
		return this.stepCount;
	}

	/** Grows with every change in the scene, before its listeners run. Never serialized. */
	get revision(): number {
		return this.revisionCount;
	}

	get playing(): boolean {
		return this.timer !== null;
	}

	/** Applies a validated patch and emits one change. An invalid patch changes nothing. */
	override setValues(patch: CitySceneOptions): this {
		return super.setValues(validatePatch(patch, SCENE_SCHEMA, KIND));
	}

	/** Advances by a positive integer number of steps, even while paused. */
	tick(count: number = 1): this {
		if (!Number.isInteger(count) || count < 1) {
			throw new RangeError('tick count must be a positive integer');
		}
		this.stepCount += count;
		this.emitChange();
		return this;
	}

	/** Starts playback once at the configured interval. */
	play(): this {
		if (this.playing) return this;
		this.startTimer();
		this.emitChange();
		return this;
	}

	/** Stops playback at the current step. */
	pause(): this {
		if (!this.playing) return this;
		this.stopTimer();
		this.emitChange();
		return this;
	}

	/** Stops playback and returns the clock to step zero. */
	reset(): this {
		this.stopTimer();
		this.stepCount = 0;
		this.emitChange();
		return this;
	}

	/** Replaces the root seed while preserving the clock and subtree. */
	override reroll(): this {
		this.ownSeed = hashSeed(this.ownSeed, KIND, 'reroll');
		this.emitChange();
		return this;
	}

	/** Saves the resolved seed and scene inputs, excluding clock progress. */
	override toJSON(): CitySceneJSON {
		const inputs = super.toJSON();
		return {
			...inputs,
			kind: KIND,
			seed: this.seed,
			tickMs: this.tickMs,
			children: inputs.children ?? []
		};
	}

	/** Restores a paused scene. Missing scene fields or malformed descendants throw RangeError. */
	static override fromJSON(json: unknown): CityScene {
		const scene = CityNode.restore(json, KIND);
		if (!(scene instanceof CityScene)) throw new RangeError('kind must resolve to CityScene');
		return scene;
	}

	protected override valueSchema(): ValueSchema {
		return SCENE_SCHEMA;
	}

	protected override applyValue(key: string, value: unknown): void {
		if (key === 'seed' && typeof value === 'number') {
			this.ownSeed = value;
			return;
		}
		if (key === 'tickMs' && typeof value === 'number') {
			this.tickInterval = value;
			if (this.playing) this.startTimer();
			return;
		}
		super.applyValue(key, value);
	}

	protected override emitChange(source: CityNode = this): void {
		this.revisionCount += 1;
		super.emitChange(source);
	}

	private startTimer(): void {
		this.stopTimer();
		this.timer = setInterval(() => this.tick(1), this.tickInterval);
	}

	private stopTimer(): void {
		if (this.timer === null) return;
		clearInterval(this.timer);
		this.timer = null;
	}
}

const KIND = 'CityScene';

/** Finds the first direct child of `type` on the nearest ancestor CityScene (or self). */
export function findSceneChild<T extends CityNode>(
	node: CityNode,
	type: abstract new (...args: never[]) => T
): T | undefined {
	let current: CityNode | null = node;
	while (current && !(current instanceof CityScene)) current = current.parent;
	return current?.children.find((child): child is T => child instanceof type);
}
const SCENE_SCHEMA = {
	name: { type: 'string' },
	seed: { type: 'seed' },
	tickMs: { type: 'number', min: defaults.minTickMs, max: defaults.maxTickMs }
} as const satisfies ValueSchema;

function fromSceneJSON(
	name: string | undefined,
	json: Readonly<Record<string, unknown>>
): CityScene {
	const { seed, tickMs, children, kind, variation, ...fields } = json;
	if (typeof seed !== 'number') throw new RangeError('seed must be a resolved number');
	if (typeof tickMs !== 'number') throw new RangeError('tickMs must be a number');
	if (!Array.isArray(children)) throw new RangeError('children must be an array');
	return new CityScene({ ...fields, name, seed, tickMs });
}

defineKind(KIND, fromSceneJSON);
