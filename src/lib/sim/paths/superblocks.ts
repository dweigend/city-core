/** Removes unused lanes only when the dual graph remains a forest and both endpoints stay served. */

import { area, type Ring } from '../grid/planar-geometry.ts';
import { hashSeed } from '../seeded-random.ts';
import { Forest } from './forest.ts';
import type { Graph, Street } from './street-graph.ts';

/** Returns the superblock representative of each cell, with closed links retained for lookup. */
export function superblocks(
	graph: Graph,
	rings: readonly Ring[],
	factor: number,
	seed: number
): readonly number[] {
	const groups = new Forest(rings.length);
	if (!factor) return rings.map((_, cell) => cell);
	const areas = rings.map(area);
	const sizes = areas.slice();
	const degrees = graph.nodes.map((node) => node.links.length);
	const cut = new Set(graph.edges.filter((edge) => edge.side < 0).map((edge) => edge.cell));
	const lanes = graph.edges.filter(eligible).map((edge) => ({
		edge,
		order: hashSeed(seed, 'merge', edge.key)
	}));
	lanes.sort((first, last) => first.order - last.order || first.edge.slope - last.edge.slope);
	for (const { edge } of lanes) {
		const { from, to, cell, other } = edge;
		if (cut.has(cell) || cut.has(other)) continue;
		if (degrees[from.index] <= 2 || degrees[to.index] <= 2) continue;
		const left = groups.root(cell);
		const right = groups.root(other);
		const combined = sizes[left] + sizes[right];
		const limit = (factor * (areas[cell] + areas[other])) / 2;
		if (combined > limit || !groups.join(left, right)) continue;
		sizes[left] = combined;
		edge.open = false;
		degrees[from.index]--;
		degrees[to.index]--;
	}
	return rings.map((_, cell) => groups.root(cell));
}

function eligible(edge: Street): boolean {
	return (
		edge.rank === 'lane' &&
		edge.other >= 0 &&
		edge.profile === 'walk' &&
		edge.flow === 0 &&
		!edge.from.landing &&
		!edge.to.landing
	);
}
