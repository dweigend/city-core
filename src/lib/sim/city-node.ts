/** Owns scene graph links, stable child seeds, and change propagation. */

import { type CityNodeJSON, defineKind, type ParsedNode, readNode } from './node-json.ts';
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
	/** Explicit seed that replaces the one derived from the parent. */
	protected pinnedSeed?: number;
	private nodeName: string = defaults.name;
	private parentNode: CityNode | null = null;
	private childNodes: readonly CityNode[] = Object.freeze([]);
	private variation = 0;
	private kindIndices?: ReadonlyMap<CityNode, number>;
	private readonly listeners = new Set<ChangeListener>();

	/** Creates a detached node. Subclasses supply their registered kind and check their own options. */
	constructor(options: CityNodeOptions = {}, kind: string = KIND) {
		this.id = nextId++;
		this.kind = kind;
		if (kind === KIND) validatePatch(options, NODE_SCHEMA, KIND);
		this.nodeName = validateString('name', options.name ?? defaults.name);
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

	/** Explicit seed, or one derived from the parent and stable key, plus the local reroll count. */
	get seed(): number {
		return this.plannedSeed();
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
			parent.link(parent.children.filter((child) => !incoming.has(child)));
		}
		for (const node of incoming) node.parentNode = this;
		this.link([...retained, ...incoming]);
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
		this.link(retained);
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

	/** Validates the whole patch before applying it. Known undefined entries are ignored. */
	setValues(patch: Readonly<Record<string, unknown>>): this {
		const values = validatePatch(patch, this.valueSchema(), this.kind);
		this.checkedName(values.name);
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
		const parsed = readNode(json, expectedKind);
		CityNode.restoreSubtree(parsed);
		return parsed.node;
	}

	/** Links parents before their descendants, so attachment checks see the final ancestors. */
	private static restoreSubtree({ node, variation, children }: ParsedNode): void {
		node.variation = variation;
		const parsed = Array.from(children, (child) => readNode(child));
		for (const child of parsed) child.node.variation = child.variation;
		node.add(...parsed.map((child) => child.node));
		for (const child of parsed) CityNode.restoreSubtree(child);
	}

	protected get rerollCount(): number {
		return this.variation;
	}

	/** Seed this node has, or would have after a pending rename or reroll (A6). */
	protected plannedSeed(name = this.name, variation = this.variation): number {
		const { parent, kind } = this;
		const derived = () =>
			parent ? hashSeed(parent.seed, kind, name || parent.kindIndex(this)) : this.ownSeed;
		const seed = this.pinnedSeed ?? derived();
		return variation === 0 ? seed : hashSeed(seed, 'reroll', variation);
	}

	/** Returns a patched name, or the current one. Rejects non-strings and names of siblings. */
	protected checkedName(name: unknown = this.nodeName): string {
		const checked = validateString('name', name);
		const taken =
			checked &&
			checked !== this.nodeName &&
			this.parent?.children.some((child) => child.name === checked);
		if (taken) throw new RangeError('name must be unique among siblings');
		return checked;
	}

	protected valueSchema(): ValueSchema {
		return NODE_SCHEMA;
	}

	protected applyValue(key: string, value: unknown): void {
		if (key === 'name' && typeof value === 'string') this.nodeName = value;
	}

	/** Rejects an incompatible parent before any links change. The base class accepts every parent. */
	protected validateParent(_parent: CityNode): void {}

	/**
	 * Notifies ancestors first. Overrides invalidate their state before calling super, so every cache
	 * and the scene revision are current before the first listener runs.
	 */
	protected emitChange(source: CityNode = this): void {
		this.parent?.emitChange(source);
		const event: ChangeEvent = { type: 'change', target: source };
		for (const listener of this.listeners) listener(event);
	}

	private link(children: CityNode[]): void {
		this.childNodes = Object.freeze(children);
		this.kindIndices = undefined;
	}

	/** Position among same-kind children, cached so seeding a large flat scene stays linear. */
	private kindIndex(child: CityNode): number {
		this.kindIndices ??= indexByKind(this.childNodes);
		return this.kindIndices.get(child) ?? -1;
	}

	private validateChild(node: CityNode, names: Set<string>): void {
		if (!(node instanceof CityNode)) throw new RangeError('children must be CityNode instances');
		for (let ancestor: CityNode | null = this; ancestor; ancestor = ancestor.parent) {
			if (ancestor === node) throw new RangeError('children cannot include self or ancestors');
		}
		if (node.name && names.has(node.name))
			throw new RangeError('name must be unique among siblings');
		names.add(node.name);
		node.validateParent(this);
	}
}

function indexByKind(children: readonly CityNode[]): ReadonlyMap<CityNode, number> {
	const counts = new Map<string, number>();
	return new Map(
		children.map((child) => {
			const index = counts.get(child.kind) ?? 0;
			counts.set(child.kind, index + 1);
			return [child, index];
		})
	);
}

const KIND = 'CityNode';
const NODE_SCHEMA: ValueSchema = { name: { type: 'string' } };

defineKind(
	KIND,
	(name, { kind: _kind, variation: _variation, children: _children, ...fields }) =>
		new CityNode({ ...fields, name })
);
