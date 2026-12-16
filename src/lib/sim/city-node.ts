/** Owns scene graph links, stable child seeds, and change propagation. */

import { type CityNodeJSON, defineKind, readNode } from './node-json.ts';
import { hashSeed, defaults as rngDefaults } from './seeded-random.ts';
import { type ValueSchema, validatePatch, validateString } from './value-validation.ts';

export type CityNodeOptions = {
	/** Stable key unique among siblings. An empty name uses the index among same-kind siblings. */
	readonly name?: string;
};

export type ChangeEvent = {
	/** Emitted after a successful update. */
	readonly type: 'change';
	/** Node where the change originated, even when observed by an ancestor. */
	readonly target: CityNode;
};
export type ChangeListener = (event: ChangeEvent) => void;
export type { CityNodeJSON };

export const defaults = { name: '' } as const;
let nextId = 1;

export { defineKind };

/** A headless subtree with one parent and ordered children. */
export class CityNode {
	/** Runtime identity, excluded from serialization and seeding. */
	readonly id: number;
	readonly kind: string;
	protected ownSeed: number = rngDefaults.seed;
	private nodeName: string;
	private parentNode: CityNode | null = null;
	private childNodes: readonly CityNode[] = Object.freeze([]);
	private variation = 0;
	private readonly listeners = new Set<ChangeListener>();

	/** Creates a detached node. Subclasses supply their registered kind. */
	constructor(options: CityNodeOptions = {}, kind: string = KIND) {
		this.id = nextId++;
		this.kind = kind;
		this.nodeName =
			options.name === undefined ? defaults.name : validateString('name', options.name);
	}

	get name(): string {
		return this.nodeName;
	}

	/** Null while detached or at the root. */
	get parent(): CityNode | null {
		return this.parentNode;
	}

	/** Frozen snapshot in traversal order. */
	get children(): readonly CityNode[] {
		return this.childNodes;
	}

	/** Derived from the parent, stable key and local reroll count. */
	get seed(): number {
		const parent = this.parent;
		const key =
			this.name || parent?.children.filter((child) => child.kind === this.kind).indexOf(this);
		const seed = parent ? hashSeed(parent.seed, this.kind, key ?? 0) : this.ownSeed;
		return this.variation === 0 ? seed : hashSeed(seed, 'reroll', this.variation);
	}

	/** Moves the batch in order. Cycles and duplicate names fail before any links change. */
	add(...nodes: CityNode[]): this {
		if (!nodes.length) return this;
		const incoming = new Set(nodes);
		const retained = this.children.filter((child) => !incoming.has(child));
		const names = new Set(retained.map((child) => child.name));
		const previous = new Set<CityNode>();
		for (const node of incoming) {
			this.validateChild(node, names);
			if (node.parent && node.parent !== this) previous.add(node.parent);
		}
		for (const parent of previous) {
			parent.childNodes = Object.freeze(parent.children.filter((child) => !incoming.has(child)));
		}
		for (const node of incoming) node.parentNode = this;
		this.childNodes = Object.freeze([...retained, ...incoming]);
		for (const parent of previous) parent.emitChange();
		this.emitChange();
		return this;
	}

	/** Detaches direct children, ignoring nodes owned elsewhere. */
	remove(...nodes: CityNode[]): this {
		const removed = new Set(nodes);
		const retained = this.children.filter((child) => !removed.has(child));
		if (retained.length === this.children.length) return this;
		for (const node of removed) {
			if (node.parent === this) node.parentNode = null;
		}
		this.childNodes = Object.freeze(retained);
		this.emitChange();
		return this;
	}

	/** Detaches this subtree if attached. */
	removeFromParent(): this {
		this.parent?.remove(this);
		return this;
	}

	/** Visits the root first, then each child subtree in order. */
	traverse(visit: (node: CityNode) => void): void {
		visit(this);
		for (const child of this.children) child.traverse(visit);
	}

	/** Advances the local variation without changing sibling seeds. */
	reroll(): this {
		this.variation += 1;
		this.emitChange();
		return this;
	}

	/** Validates the whole patch before applying it. Undefined entries are ignored. */
	setValues(patch: Readonly<Record<string, unknown>>): this {
		const values = validatePatch(patch, this.valueSchema(), this.kind);
		const name = values.name;
		if (name && name !== this.name && this.parent?.children.some((child) => child.name === name)) {
			throw new RangeError('name must be unique among siblings');
		}
		for (const [key, value] of Object.entries(values)) this.applyValue(key, value);
		if (Object.keys(values).length) this.emitChange();
		return this;
	}

	/** Observes changes to this subtree, including changes to its links. */
	addEventListener(type: 'change', listener: ChangeListener): void {
		if (type === 'change') this.listeners.add(listener);
	}

	/** Stops notifying this listener for subsequent changes. */
	removeEventListener(type: 'change', listener: ChangeListener): void {
		if (type === 'change') this.listeners.delete(listener);
	}

	/** Saves subtree inputs, omitting defaults and runtime identities. */
	toJSON(): CityNodeJSON {
		const { kind, name, variation, children } = this;
		return {
			kind,
			...(name && { name }),
			...(variation > 0 && { variation }),
			...(children.length > 0 && { children: children.map((child) => child.toJSON()) })
		};
	}

	/** Restores registered kinds recursively. Invalid inputs throw RangeError. */
	static fromJSON(json: unknown): CityNode {
		return CityNode.restore(json);
	}

	protected static restore(json: unknown, expectedKind?: string): CityNode {
		const { node, variation, children } = readNode(json, expectedKind);
		node.variation = variation;
		return node.add(...Array.from(children, CityNode.fromJSON));
	}

	protected get rerollCount(): number {
		return this.variation;
	}

	protected valueSchema(): ValueSchema {
		return NODE_SCHEMA;
	}

	protected applyValue(key: string, value: unknown): void {
		if (key === 'name' && typeof value === 'string') this.nodeName = value;
	}

	protected emitChange(source: CityNode = this): void {
		const event: ChangeEvent = { type: 'change', target: source };
		for (const listener of this.listeners) listener(event);
		this.parent?.emitChange(source);
	}

	private validateChild(node: CityNode, names: Set<string>): void {
		for (let ancestor: CityNode | null = this; ancestor; ancestor = ancestor.parent) {
			if (ancestor === node) throw new RangeError('children cannot include self or ancestors');
		}
		if (node.name && names.has(node.name))
			throw new RangeError('name must be unique among siblings');
		names.add(node.name);
	}
}

const KIND = 'CityNode';
const NODE_SCHEMA: ValueSchema = { name: { type: 'string' } };

defineKind(KIND, (name) => new CityNode({ name }));
