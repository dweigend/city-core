// Owns the headless scene seed and clock, with serialization for scene inputs.

import { CityNode, type CityNodeJSON, type CityNodeOptions } from './city-node.ts';
import { hashSeed, resolveSeed, defaults as rngDefaults } from './seeded-random.ts';
import { type ValueSchema, validateNumber } from './value-validation.ts';

export interface CitySceneOptions extends CityNodeOptions {
	readonly seed?: number | 'random';
	readonly tickMs?: number;
}

export interface CitySceneJSON extends CityNodeJSON {
	readonly kind: 'CityScene';
	readonly seed: number;
	readonly tickMs: number;
	readonly children: readonly CityNodeJSON[];
}

export const defaults = {
	seed: rngDefaults.seed,
	tickMs: 1000,
	minTickMs: 16,
	maxTickMs: 60000,
	name: ''
} as const;

const SCENE_SCHEMA = {
	name: { type: 'string' },
	seed: { type: 'seed' },
	tickMs: { type: 'number', min: defaults.minTickMs, max: defaults.maxTickMs }
} as const satisfies ValueSchema;

export class CityScene extends CityNode {
	private tickInterval: number;
	private stepCount = 0;
	private timer: ReturnType<typeof setInterval> | null = null;

	constructor(options: CitySceneOptions = {}) {
		super({ name: options.name }, 'CityScene');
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

	get step(): number {
		return this.stepCount;
	}

	get playing(): boolean {
		return this.timer !== null;
	}

	tick(count = 1): this {
		if (!Number.isInteger(count) || count < 1) {
			throw new RangeError('tick count must be a positive integer');
		}
		this.stepCount += count;
		this.emitChange();
		return this;
	}

	play(): this {
		if (this.playing) return this;
		this.startTimer();
		this.emitChange();
		return this;
	}

	pause(): this {
		if (!this.playing) return this;
		this.stopTimer();
		this.emitChange();
		return this;
	}

	reset(): this {
		this.stopTimer();
		this.stepCount = 0;
		this.emitChange();
		return this;
	}

	override reroll(): this {
		this.ownSeed = hashSeed(this.ownSeed, 'CityScene', 'reroll');
		this.emitChange();
		return this;
	}

	override toJSON(): CitySceneJSON {
		return {
			kind: 'CityScene',
			seed: this.seed,
			tickMs: this.tickMs,
			children: this.children.map((child) => child.toJSON()),
			...(this.name && { name: this.name })
		};
	}

	static override fromJSON(json: CitySceneJSON): CityScene {
		if (json?.kind !== 'CityScene') throw new RangeError('Invalid CityScene JSON');
		const scene = new CityScene({ seed: json.seed, tickMs: json.tickMs, name: json.name });
		return scene.addJSONChildren(json.children);
	}

	protected override valueSchema(): ValueSchema {
		return SCENE_SCHEMA;
	}

	protected override applyValue(key: string, value: unknown): void {
		if (key === 'seed') {
			this.ownSeed = value as number;
			return;
		}
		if (key === 'tickMs') {
			this.tickInterval = value as number;
			if (this.playing) this.startTimer();
			return;
		}
		super.applyValue(key, value);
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
