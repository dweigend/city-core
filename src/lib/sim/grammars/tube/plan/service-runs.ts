/** Splits routed trees into unbranched duct runs, along which the flow never falls. */

import type { Vec2 } from '../../../ports.ts';
import { MEDIA, type Medium } from './service-demand.ts';
import { pointOf } from './service-grid.ts';
import { type RouteForest, TERMINAL } from './service-routing.ts';
import type { WallChart } from './wall-charts.ts';

/** Unbranched duct from its first inlet to a junction, the roof or the ground. */
export interface ServiceRun {
	readonly key: string;
	/** Key of the terminal node that all runs of one network share. */
	readonly network: string;
	readonly medium: Medium;
	/** Chart points in flow direction; a branch ends on its trunk. */
	readonly points: readonly Vec2[];
	/** Flow behind each node in equivalent square meters. */
	readonly flows: readonly number[];
	readonly isTrunk: boolean;
}

/** Upstream neighbors of every node, heaviest first, and the flow behind it. */
interface FlowTree {
	readonly children: ReadonlyMap<number, readonly number[]>;
	readonly flow: Float64Array;
}

/** Heaviest-path runs of all trees, one list per network with its trunk first. */
export function planRuns(forest: RouteForest): ServiceRun[][] {
	const { key } = forest.grid.chart;
	const roots: number[] = [];
	forest.parent.forEach((next, node) => {
		if (next === TERMINAL) roots.push(node);
	});
	const tree = accumulate(forest, roots);
	return roots.map((root) => runsFrom(forest, tree, `duct/${key}/${root}`, root));
}

/** The run that ends in `last`, followed by all branches that join it. */
function runsFrom(
	forest: RouteForest,
	tree: FlowTree,
	network: string,
	last: number,
	junction?: number
): ServiceRun[] {
	const { grid, medium } = forest;
	const nodes = [last];
	for (let next = tree.children.get(last)?.[0]; next !== undefined; ) {
		nodes.push(next);
		next = tree.children.get(next)?.[0];
	}
	nodes.reverse();
	const path = junction === undefined ? nodes : [...nodes, junction];
	const points = path.map((node) => pointOf(grid, node));
	const run: ServiceRun = {
		key: `${network}/${last}`,
		network,
		medium: MEDIA[medium[last]],
		points: unroll(points, grid.chart),
		flows: nodes.map((node) => tree.flow[node]),
		isTrunk: junction === undefined
	};
	const branches = nodes.flatMap((node) =>
		(tree.children.get(node) ?? [])
			.slice(1)
			.flatMap((branch) => runsFrom(forest, tree, network, branch, node))
	);
	return [run, ...branches];
}

/** Sums all inflows from the leaves down to the terminals. */
function accumulate({ parent, inflow }: RouteForest, roots: readonly number[]): FlowTree {
	const children = new Map<number, number[]>();
	parent.forEach((next, node) => {
		if (next >= 0) children.set(next, [...(children.get(next) ?? []), node]);
	});
	const flow = inflow.slice();
	const order = [...roots];
	for (let i = 0; i < order.length; i++) order.push(...(children.get(order[i]) ?? []));
	for (const node of order.toReversed())
		for (const child of children.get(node) ?? []) flow[node] += flow[child];
	for (const siblings of children.values()) siblings.sort((a, b) => flow[b] - flow[a] || a - b);
	return { children, flow };
}

/** Keeps a run over the seam of a drum continuous in chart space. */
function unroll(points: readonly Vec2[], { length, isPeriodic }: WallChart): readonly Vec2[] {
	if (!isPeriodic) return points;
	let last = points[0][0];
	return points.map(([s, y]): Vec2 => {
		last = s + Math.round((last - s) / length) * length;
		return [last, y];
	});
}
