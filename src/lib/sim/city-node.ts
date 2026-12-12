// Owns the scene graph, change propagation, and node serialization.

import { hashSeed, defaults as rngDefaults } from './seeded-random.ts';
import {
	type ValueSchema,
	validateNumber,
	validateString,
	validateValue
} from './value-validation.ts';

export type ChangeEvent = { readonly type: 'change'; readonly target: CityNode };
export type ChangeListener = (event: ChangeEvent) => void;
export type CityNodeOptions = { readonly name?: string };
export interface CityNodeJSON {
	readonly kind: string;
	readonly name?: string;
	readonly variation?: number;
	readonly children?: readonly CityNodeJSON[];
}

type NodeFactory = (json: CityNodeJSON) => CityNode;

export const defaults = { name: '' } as const;

const NODE_SCHEMA: ValueSchema = { name: { type: 'string' } };
const VARIATION_RULE = { type: 'number', min: 0, integer: true } as const;
const kinds = new Map<string, NodeFactory>();
let nextId = 1;

// Each kind registers its own constructor to keep dependencies pointing down.
export function defineKind(kind: string, create: NodeFactory): void {
	kinds.set(kind, create);
}

export class CityNode {
	readonly id: number;
	readonly kind: string;
	name: string;
	parent: CityNode | null = null;
	readonly children: CityNode[] = [];

	protected ownSeed: number = rngDefaults.seed;
	private variation = 0;
	private readonly listeners = new Set<ChangeListener>();

	constructor(options: CityNodeOptions = {}, kind = 'CityNode') {
		this.id = nextId++;
		this.kind = kind;
		this.name = options.name === undefined ? defaults.name : validateString('name', options.name);
	}

	get seed(): number {
		const seed = this.baseSeed();
		if (this.variation === 0) return seed;
		return hashSeed(seed, 'reroll', this.variation);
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
			const index = this.children.indexOf(node);
			if (index === -1) continue;
			this.children.splice(index, 1);
			node.parent = null;
			changed = true;
		}
		if (changed) this.emitChange();
		return this;
	}

	removeFromParent(): this {
		this.parent?.remove(this);
		return this;
	}

	traverse(visit: (node: CityNode) => void): void {
		visit(this);
		for (const child of [...this.children]) child.traverse(visit);
	}

	reroll(): this {
		this.variation += 1;
		this.emitChange();
		return this;
	}

	setValues(patch: Readonly<Record<string, unknown>>): this {
		const schema = this.valueSchema();
		const validated: [string, unknown][] = [];
		for (const [key, value] of Object.entries(patch)) {
			if (value === undefined) continue;
			if (!Object.hasOwn(schema, key))
				throw new RangeError(`Unknown property "${key}" on ${this.kind}`);
			validated.push([key, validateValue(key, value, schema[key])]);
		}
		for (const [key, value] of validated) this.applyValue(key, value);
		if (validated.length > 0) this.emitChange();
		return this;
	}

	addEventListener(type: 'change', listener: ChangeListener): void {
		if (type === 'change') this.listeners.add(listener);
	}

	removeEventListener(type: 'change', listener: ChangeListener): void {
		if (type === 'change') this.listeners.delete(listener);
	}

	toJSON(): CityNodeJSON {
		const { kind, name, variation, children } = this;
		return {
			kind,
			...(name && { name }),
			...(variation > 0 && { variation }),
			...(children.length > 0 && { children: children.map((child) => child.toJSON()) })
		};
	}

	static fromJSON(json: CityNodeJSON): CityNode {
		const create = kinds.get(json.kind);
		const node = create ? create(json) : new CityNode({ name: json.name }, json.kind || 'CityNode');
		if (json.variation !== undefined) {
			node.variation = validateNumber('variation', json.variation, VARIATION_RULE);
		}
		return node.addJSONChildren(json.children);
	}

	protected addJSONChildren(children?: readonly CityNodeJSON[]): this {
		for (const child of children ?? []) this.add(CityNode.fromJSON(child));
		return this;
	}

	protected valueSchema(): ValueSchema {
		return NODE_SCHEMA;
	}

	protected applyValue(key: string, value: unknown): void {
		if (key === 'name') this.name = value as string;
	}

	protected emitChange(source: CityNode = this): void {
		const event: ChangeEvent = { type: 'change', target: source };
		for (const listener of this.listeners) listener(event);
		this.parent?.emitChange(source);
	}

	private baseSeed(): number {
		const parent = this.parent;
		if (!parent) return this.ownSeed;
		return hashSeed(parent.seed, this.kind, this.name || parent.children.indexOf(this));
	}

	private isDescendantOf(candidate: CityNode): boolean {
		for (let ancestor = this.parent; ancestor; ancestor = ancestor.parent) {
			if (ancestor === candidate) return true;
		}
		return false;
	}
}
