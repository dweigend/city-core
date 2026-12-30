/** Shader counterpart of the CPU strand constraints: curvature, segment length and wall contact. */

import { float, If, Loop, max, select, uint, vec4 } from 'three/tsl';
import type { Node, StorageBufferNode } from 'three/webgpu';
import { HANGING_NODES } from '../../../../sim/flora/growers/hanging/hanging-types.ts';

/** Clearance between strand and wall in meters. */
const WALL_GAP = 0.07;

/** One strand as read by its invocation. */
export interface StrandState {
	readonly nodes: StorageBufferNode<'vec4'>;
	/** Buffer index of the first node. */
	readonly base: Node<'uint'>;
	/** Segment length in meters. */
	readonly segment: Node<'float'>;
	readonly normal: Node<'vec3'>;
	readonly wallOffset: Node<'float'>;
	readonly tangent: Node<'vec3'>;
	readonly phase: Node<'float'>;
	readonly depth: Node<'float'>;
	readonly kick: Node<'float'>;
}

/** Runs one projection from the root to the tip. The root node never moves. */
export function projectStrand(strand: StrandState, bend: Node<'float'>): void {
	const { nodes, base, segment } = strand;
	Loop({ start: uint(1), end: uint(HANGING_NODES), type: 'uint' }, ({ i }) => {
		const at = base.add(i).toVar();
		const before = nodes.element(at.sub(1)).xyz.toVar();
		const node = nodes.element(at).xyz.toVar();
		const isFree = i.greaterThan(uint(1));
		If(isFree, () => {
			straighten(strand, i, before, node, bend);
		});
		const delta = node.sub(before).toVar();
		const distance = max(delta.length(), 1e-5);
		const correction = delta.mul(distance.sub(segment).div(distance)).toVar();
		before.addAssign(correction.mul(select(isFree, float(0.5), float(0))));
		node.subAssign(correction.mul(select(isFree, float(0.5), float(1))));
		clearWall(strand, node);
		If(isFree, () => {
			clearWall(strand, before);
			nodes.element(at.sub(1)).assign(vec4(before, segment));
		});
		nodes.element(at).assign(vec4(node, segment));
	});
}

/** Spreads the curvature of three neighbors over all of them. */
function straighten(
	strand: StrandState,
	i: Node<'uint'>,
	before: Node<'vec3'>,
	node: Node<'vec3'>,
	bend: Node<'float'>
): void {
	const { nodes, base, segment } = strand;
	const far = base.add(i).sub(2).toVar();
	const first = nodes.element(far).xyz.toVar();
	const share = i.toFloat().div(HANGING_NODES - 1);
	const weight = bend.mul(share.mul(0.6).oneMinus());
	const mass = select(i.equal(uint(2)), float(5), float(6));
	const curvature = first.sub(before.mul(2)).add(node).mul(weight.div(mass)).toVar();
	before.addAssign(curvature.mul(2));
	node.subAssign(curvature);
	If(i.greaterThan(uint(2)), () => {
		first.subAssign(curvature);
		clearWall(strand, first);
		nodes.element(far).assign(vec4(first, segment));
	});
}

/** Pushes one node out of the facade. */
function clearWall({ normal, wallOffset }: StrandState, node: Node<'vec3'>): void {
	const distance = node.dot(normal).sub(wallOffset);
	node.addAssign(normal.mul(max(float(WALL_GAP).sub(distance), 0)));
}
