/** Merges narrow clipped lattice fragments without deleting shared boundary stops. */

import type { Cell } from './cell-frame.ts';
import { area, distance, type Edge, edgeKey, edges, type Ring } from './planar-geometry.ts';
import { trace } from './region-boundary.ts';

/** Prefers the longest shared edge whose removal produces a single ring. */
export function mergeSlivers(cells: Cell[], minimumArea: number): Cell[] {
	const active = new Map(cells.map((cell) => [cell.key, cell]));
	const owners = new Map<string, Cell>();
	for (const cell of cells) {
		for (const edge of edges(cell.ring)) owners.set(edgeKey(edge), cell);
	}
	for (const key of active.keys()) {
		const cell = active.get(key);
		if (!cell || area(cell.ring) >= minimumArea) continue;
		absorbSliver(cell, owners, active);
	}
	return [...active.values()];
}

function absorbSliver(cell: Cell, owners: Map<string, Cell>, active: Map<string, Cell>): void {
	for (const neighbor of rankNeighbors(cell, owners)) {
		const ring = combineRings(cell, neighbor);
		if (!ring) continue;
		const merged = { key: neighbor.key, ring };
		replaceOwners(owners, cell, neighbor, merged);
		active.set(neighbor.key, merged);
		active.delete(cell.key);
		return;
	}
}

function rankNeighbors(cell: Cell, owners: ReadonlyMap<string, Cell>): Cell[] {
	const lengths = new Map<Cell, number>();
	for (const [start, end] of edges(cell.ring)) {
		const neighbor = owners.get(edgeKey([end, start]));
		if (!neighbor) continue;
		lengths.set(neighbor, Math.max(lengths.get(neighbor) ?? 0, distance(start, end)));
	}
	return [...lengths].sort((first, second) => second[1] - first[1]).map(([neighbor]) => neighbor);
}

function combineRings(cell: Cell, neighbor: Cell): Ring | undefined {
	const boundary = new Map<string, Edge>();
	for (const edge of [...edges(cell.ring), ...edges(neighbor.ring)]) {
		const reverse = edgeKey([edge[1], edge[0]]);
		if (!boundary.delete(reverse)) boundary.set(edgeKey(edge), edge);
	}
	const rings = trace(boundary.values());
	if (rings.length === 1) return rings[0];
}

function replaceOwners(owners: Map<string, Cell>, cell: Cell, neighbor: Cell, merged: Cell): void {
	for (const edge of [...edges(cell.ring), ...edges(neighbor.ring)]) owners.delete(edgeKey(edge));
	for (const edge of edges(merged.ring)) owners.set(edgeKey(edge), merged);
}
