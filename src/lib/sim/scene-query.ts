/**
 * Resolves the nodes that a layer depends on. Simulations and renderer share these rules, so a
 * grouping `CityNode` never changes what a layer finds.
 */

import type { CityNode } from './city-node.ts';
import { CityScene } from './city-scene.ts';

type NodeType<Node extends CityNode> = abstract new (...args: never[]) => Node;

/** Kinds that own their subtree: the Envelopes of an EnvelopeSet are prototypes, not houses. */
const OWNER_KINDS: ReadonlySet<string> = new Set(['EnvelopeSet']);

/** Every node below `container` in scene order, without prototypes and nested scenes. */
export function* sceneNodes(container: CityNode): Generator<CityNode, void> {
	yield* nodesBelow(container);
}

/** Outermost nodes of `type` below `container` in scene order. Their own children are parts. */
export function* sceneRoots<Node extends CityNode>(
	container: CityNode,
	type: NodeType<Node>
): Generator<Node, void> {
	for (const node of nodesBelow(container, type)) if (node instanceof type) yield node;
}

/**
 * First root of `type` in the closest group around `node` that holds one, up to its scene. A scene
 * looks inside itself.
 */
export function findNearest<Node extends CityNode>(
	node: CityNode,
	type: NodeType<Node>
): Node | undefined {
	let group = node instanceof CityScene ? node : node.parent;
	while (group) {
		const [found] = sceneRoots(group, type);
		if (found) return found;
		group = group instanceof CityScene ? null : group.parent;
	}
	return undefined;
}

/** Closest CityScene around `node`, or the top of its tree without one. */
export function sceneOf(node: CityNode): CityNode {
	let top = node;
	while (top.parent && !(top instanceof CityScene)) top = top.parent;
	return top;
}

function* nodesBelow(container: CityNode, type?: NodeType<CityNode>): Generator<CityNode, void> {
	for (const child of container.children) {
		yield child;
		const isClosed =
			OWNER_KINDS.has(child.kind) ||
			child instanceof CityScene ||
			(type !== undefined && child instanceof type);
		if (!isClosed) yield* nodesBelow(child, type);
	}
}
