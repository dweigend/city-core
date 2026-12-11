import { CityNode, type CityNodeJSON, type ValueSchema, validateValue } from './node.ts';
import { hashSeed, resolveSeed, defaults as rngDefaults } from './rng.ts';

export const defaults = {
	seed: rngDefaults.seed,
	tickMs: 1000,
	name: ''
} as const;

export interface CitySceneOptions {
	seed?: number | 'random';
	tickMs?: number;
	name?: string;
}

export interface CitySceneJSON {
	kind: 'CityScene';
	seed: number;
	tickMs: number;
	name?: string;
	children: CityNodeJSON[];
}

const SCENE_SCHEMA: ValueSchema = {
	name: { type: 'string' },
	seed: { type: 'seed' },
	tickMs: { type: 'number', min: 16, max: 60000 }
};

export class CityScene extends CityNode {
	private _tickMs: number;
	private _step = 0;
	private _playing = false;
	private timer: ReturnType<typeof setInterval> | null = null;

	constructor(opts: CitySceneOptions = {}) {
		super({ name: opts.name }, 'CityScene');
		this._ownSeed = resolveSeed(opts.seed);
		this._tickMs =
			opts.tickMs === undefined
				? defaults.tickMs
				: (validateValue('tickMs', opts.tickMs, SCENE_SCHEMA.tickMs) as number);
	}

	override get seed(): number {
		return this._ownSeed;
	}

	get tickMs(): number {
		return this._tickMs;
	}

	get step(): number {
		return this._step;
	}

	get playing(): boolean {
		return this._playing;
	}

	tick(n = 1): this {
		if (!Number.isInteger(n) || n < 1) {
			throw new RangeError('tick count must be a positive integer');
		}
		this._step += n;
		this.emitChange();
		return this;
	}

	play(): this {
		if (this._playing) return this;
		this._playing = true;
		this.startTimer();
		this.emitChange();
		return this;
	}

	pause(): this {
		if (!this._playing) return this;
		this.stopTimer();
		this._playing = false;
		this.emitChange();
		return this;
	}

	reset(): this {
		this.stopTimer();
		this._playing = false;
		this._step = 0;
		this.emitChange();
		return this;
	}

	override reroll(): this {
		this._ownSeed = hashSeed(this._ownSeed, 'CityScene', 'reroll');
		this.emitChange();
		return this;
	}

	override toJSON(): CitySceneJSON {
		const json: CitySceneJSON = {
			kind: 'CityScene',
			seed: this._ownSeed,
			tickMs: this._tickMs,
			children: this.children.map((child) => child.toJSON())
		};
		if (this.name) json.name = this.name;
		return json;
	}

	static override fromJSON(json: CitySceneJSON): CityScene {
		if (json?.kind !== 'CityScene') {
			throw new RangeError('Invalid CityScene JSON');
		}
		const scene = new CityScene({
			seed: json.seed,
			tickMs: json.tickMs,
			name: json.name
		});
		if (json.children) {
			for (const child of json.children) {
				scene.add(CityNode.fromJSON(child));
			}
		}
		return scene;
	}

	protected override valueSchema(): ValueSchema {
		return SCENE_SCHEMA;
	}

	protected override applyValue(key: string, value: unknown): void {
		if (key === 'seed') {
			this._ownSeed = value as number;
			return;
		}
		if (key === 'tickMs') {
			this._tickMs = value as number;
			if (this._playing) this.startTimer();
			return;
		}
		super.applyValue(key, value);
	}

	private startTimer(): void {
		this.stopTimer();
		this.timer = setInterval(() => this.tick(1), this._tickMs);
	}

	private stopTimer(): void {
		if (this.timer !== null) {
			clearInterval(this.timer);
			this.timer = null;
		}
	}
}
