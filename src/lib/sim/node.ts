import { hashSeed, resolveSeed, defaults as rngDefaults } from './rng.ts';

export const defaults = { name: '' } as const;

export type ValueRule =
	| { type: 'number'; min?: number; max?: number; integer?: boolean }
	| { type: 'string' }
	| { type: 'boolean' }
	| { type: 'seed' };

export type ValueSchema = Record<string, ValueRule>;
export interface ChangeEvent {
	type: 'change';
	target: CityNode;
}
export type ChangeListener = (event: ChangeEvent) => void;
export interface CityNodeOptions {
	name?: string;
}
export interface CityNodeJSON {
	kind: string;
	name?: string;
	variation?: number;
	children?: CityNodeJSON[];
}

const NODE_SCHEMA: ValueSchema = { name: { type: 'string' } };
let nextId = 1;

export function validateValue(key: string, value: unknown, rule: ValueRule): unknown {
	if (rule.type === 'seed') return resolveSeed(value as number | 'random');
	if (rule.type === 'string') {
		if (typeof value !== 'string') throw new RangeError(`${key} must be a string`);
		return value;
	}
	if (rule.type === 'boolean') {
		if (typeof value !== 'boolean') throw new RangeError(`${key} must be a boolean`);
		return value;
	}
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		throw new RangeError(`${key} must be a finite number`);
	}
	if (rule.integer && !Number.isInteger(value)) throw new RangeError(`${key} must be an integer`);
	if (rule.min !== undefined && value < rule.min)
		throw new RangeError(`${key} must be >= ${rule.min}`);
	if (rule.max !== undefined && value > rule.max)
		throw new RangeError(`${key} must be <= ${rule.max}`);
	return value;
}

export class CityNode {
	readonly id: number;
	readonly kind: string;
	name: string;
	parent: CityNode | null = null;
	readonly children: CityNode[] = [];

	protected _ownSeed: number = rngDefaults.seed;
	protected _variation = 0;
	private listeners = new Set<ChangeListener>();

	constructor(opts: CityNodeOptions = {}, kind = 'CityNode') {
		this.id = nextId++;
		this.kind = kind;
		this.name =
			opts.name === undefined
				? defaults.name
				: (validateValue('name', opts.name, NODE_SCHEMA.name) as string);
	}

	get seed(): number {
		const base = this.parent
			? hashSeed(this.parent.seed, this.kind, this.name || this.parent.children.indexOf(this))
			: this._ownSeed;
		return this._variation === 0 ? base : hashSeed(base, 'reroll', this._variation);
	}

	add(...nodes: CityNode[]): this {
		for (const node of nodes) {
			if (node === this || this.isDescendantOf(node)) {
				throw new RangeError('Cannot add a node as a child of itself or its descendant');
			}
			node.removeFromParent();
			node.parent = this;
			this.children.push(node);
		}
		if (nodes.length > 0) this.emitChange();
		return this;
	}

	remove(...nodes: CityNode[]): this {
		let changed = false;
		for (const node of nodes) {
			const idx = this.children.indexOf(node);
			if (idx !== -1) {
				this.children.splice(idx, 1);
				node.parent = null;
				changed = true;
			}
		}
		if (changed) this.emitChange();
		return this;
	}

	removeFromParent(): this {
		if (this.parent) this.parent.remove(this);
		return this;
	}

	traverse(fn: (node: CityNode) => void): void {
		fn(this);
		for (const child of [...this.children]) child.traverse(fn);
	}

	reroll(): this {
		this._variation += 1;
		this.emitChange();
		return this;
	}

	setValues(patch: Record<string, unknown>): this {
		const schema = this.valueSchema();
		const validated: [string, unknown][] = [];
		for (const [key, value] of Object.entries(patch)) {
			const rule = schema[key];
			if (!rule) throw new RangeError(`Unknown property "${key}" on ${this.kind}`);
			validated.push([key, validateValue(key, value, rule)]);
		}
		for (const [key, value] of validated) this.applyValue(key, value);
		if (validated.length > 0) this.emitChange();
		return this;
	}

	addEventListener(type: 'change', fn: ChangeListener): void {
		if (type === 'change') this.listeners.add(fn);
	}

	removeEventListener(type: 'change', fn: ChangeListener): void {
		if (type === 'change') this.listeners.delete(fn);
	}

	toJSON(): CityNodeJSON {
		const json: CityNodeJSON = { kind: this.kind };
		if (this.name) json.name = this.name;
		if (this._variation > 0) json.variation = this._variation;
		if (this.children.length > 0) json.children = this.children.map((c) => c.toJSON());
		return json;
	}

	static fromJSON(json: CityNodeJSON): CityNode {
		const node = new CityNode({ name: json.name }, json.kind || 'CityNode');
		if (json.variation !== undefined) {
			node._variation = validateValue('variation', json.variation, {
				type: 'number',
				min: 0,
				integer: true
			}) as number;
		}
		if (json.children) {
			for (const child of json.children) node.add(CityNode.fromJSON(child));
		}
		return node;
	}

	protected valueSchema(): ValueSchema {
		return NODE_SCHEMA;
	}

	protected applyValue(key: string, value: unknown): void {
		if (key === 'name') this.name = value as string;
	}

	protected emitChange(source: CityNode = this): void {
		const event: ChangeEvent = { type: 'change', target: source };
		for (const fn of this.listeners) fn(event);
		this.parent?.emitChange(source);
	}

	private isDescendantOf(candidate: CityNode): boolean {
		for (let cur = this.parent; cur; cur = cur.parent) {
			if (cur === candidate) return true;
		}
		return false;
	}
}
