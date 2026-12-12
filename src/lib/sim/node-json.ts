/** Validates shared node inputs and dispatches each kind to its own constructor. */

import type { CityNode } from './city-node.ts';
import { validateNumber, validateString } from './value-validation.ts';

type NodeFactory = (name: string | undefined, json: Readonly<Record<string, unknown>>) => CityNode;

export interface CityNodeJSON {
	/** Registered constructor key. */
	readonly kind: string;
	/** Stable sibling key, omitted for anonymous nodes. */
	readonly name?: string;
	/** Nonnegative number of rerolls since construction. */
	readonly variation?: number;
	/** Direct descendants in traversal order. */
	readonly children?: readonly CityNodeJSON[];
}

interface ParsedNode {
	/** Constructed node before restoring its subtree. */
	readonly node: CityNode;
	/** Validated reroll counter. */
	readonly variation: number;
	/** Entries still require recursive validation. */
	readonly children: readonly unknown[];
}

const kinds = new Map<string, NodeFactory>();

/** Registers a constructor that validates its own fields and receives a checked name. */
export function defineKind(kind: string, create: NodeFactory): void {
	kinds.set(kind, create);
}

/** Rejects unknown kinds before invoking a factory or descending into children. */
export function readNode(json: unknown, expectedKind?: string): ParsedNode {
	if (!isPlainRecord(json)) throw new RangeError('Node JSON must be a plain object');
	const kind = validateString('kind', json.kind);
	if (!kind) throw new RangeError('kind must be a non-empty string');
	if (expectedKind && kind !== expectedKind) throw new RangeError(`kind must be "${expectedKind}"`);
	const create = kinds.get(kind);
	if (!create) throw new RangeError(`Unknown node kind "${kind}"`);

	const name = json.name === undefined ? undefined : validateString('name', json.name);
	const variation =
		json.variation === undefined ? 0 : validateNumber('variation', json.variation, VARIATION_RULE);
	const children = json.children === undefined ? [] : json.children;
	if (!Array.isArray(children)) throw new RangeError('children must be an array');
	return { node: create(name, json), variation, children };
}

const VARIATION_RULE = { type: 'number', min: 0, integer: true } as const;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}
