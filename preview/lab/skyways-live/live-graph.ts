/**
 * Pure coordinate-free floor-level transit graph and deterministic PRNG for /lab/skyways-live.
 * Operates exclusively on UnitRef[] and GroundLink[] without world coordinates.
 */

import type { LinkReason, PortRef, SkywayTopology, UnitRef } from '#lib';

/** LinkReason codes indicating permanent geometric or vertical rejection. */
export const permanentReasons = new Set<LinkReason>([
	'water',
	'building',
	'terrain',
	'street-clearance',
	'grade',
	'span',
	'needs-core'
]);

/** Weighted directed graph edge on the coordinate-free unit@level network. */
export interface LiveGraphEdge {
	readonly to: string;
	readonly cost: number;
	readonly linkKey?: string;
}

/** Minimal active sky link record consumed by buildTransitGraph(). */
export interface BuiltSkyEdge {
	readonly key: string;
	readonly from: PortRef;
	readonly to: PortRef;
	readonly length: number;
	readonly built: boolean;
}

/** Builds a weighted floor-node adjacency map from ground links, vertical cores, and built skyways. */
export function buildTransitGraph(
	topology: SkywayTopology,
	links: Iterable<BuiltSkyEdge>,
	verticalCost: number
): Map<string, LiveGraphEdge[]> {
	const adj = new Map<string, LiveGraphEdge[]>();
	for (const unit of topology.units) addUnitCoreEdges(adj, unit, verticalCost);
	for (const g of topology.ground) {
		const [a, b] = [nodeId(g.from, 0), nodeId(g.to, 0)];
		pushEdge(adj, a, { to: b, cost: g.length });
		pushEdge(adj, b, { to: a, cost: g.length });
	}
	for (const link of links) {
		if (!link.built) continue;
		const [a, b] = [nodeId(link.from.unit, link.from.level), nodeId(link.to.unit, link.to.level)];
		const cost = link.length * 0.72;
		pushEdge(adj, a, { to: b, cost, linkKey: link.key });
		pushEdge(adj, b, { to: a, cost, linkKey: link.key });
	}
	return adj;
}

/** Ranks candidate unit pairs with moderate ground walking distance for elevated shortcuts. */
export function rankCandidatePairs(
	topology: SkywayTopology
): readonly (readonly [UnitRef, UnitRef, number])[] {
	const byKey = new Map(topology.units.map((u) => [u.key, u]));
	const out: (readonly [UnitRef, UnitRef, number])[] = [];
	const seen = new Set<string>();
	for (const g of topology.ground) {
		if (g.length < 10 || g.length > 65) continue;
		const [a, b] = [byKey.get(g.from), byKey.get(g.to)];
		if (!a || !b || a.ports.length < 2 || b.ports.length < 2) continue;
		const sig = pairKey(a.key, b.key);
		if (seen.has(sig)) continue;
		seen.add(sig);
		out.push([a, b, g.length]);
	}
	return out.sort((x, y) => x[2] - y[2]);
}

/** Picks up to maxCount untried same-level elevated PortRef pairs between two units (upper levels first). */
export function pickPortPairs(
	a: UnitRef,
	b: UnitRef,
	banned: ReadonlySet<string>,
	active: Iterable<BuiltSkyEdge>,
	maxCount = 4
): (readonly [PortRef, PortRef])[] {
	const busy = new Set<string>();
	for (const l of active) {
		busy.add(l.from.key);
		busy.add(l.to.key);
	}
	const docksA = a.ports
		.filter((p) => p.kind !== 'core' && p.kind !== 'ground' && !busy.has(p.key))
		.sort((x, y) => y.level - x.level);
	const docksB = b.ports
		.filter((p) => p.kind !== 'core' && p.kind !== 'ground' && !busy.has(p.key))
		.sort((x, y) => y.level - x.level);
	const pairs = docksA.flatMap((pa) =>
		docksB
			.filter((pb) => pb.level === pa.level && !banned.has(pairKey(pa.key, pb.key)))
			.map((pb): readonly [PortRef, PortRef] => [pa, pb])
	);
	return pairs.slice(0, maxCount);
}

/** Dijkstra shortest path over unit@level nodes returning cost and traversed sky link keys. */
export function shortestPath(
	adj: Map<string, LiveGraphEdge[]>,
	start: string,
	goal: string
): { readonly cost: number; readonly skyKeys: readonly string[] } | null {
	const dist = new Map<string, number>([[start, 0]]);
	const prev = new Map<string, { readonly from: string; readonly linkKey?: string }>();
	const open: [number, string][] = [[0, start]];
	while (open.length) {
		open.sort((a, b) => b[0] - a[0]);
		const top = open.pop();
		if (!top) break;
		const [d, u] = top;
		if (u === goal) return tracePath(prev, goal, d);
		if (d > (dist.get(u) ?? Infinity)) continue;
		relaxNeighbors(adj.get(u) ?? [], u, d, dist, prev, open);
	}
	return null;
}

/** Builds a canonical floor-level node identifier. */
export function nodeId(unit: string, level: number): string {
	return `${unit}@${level}`;
}

/** Returns the highest elevated docking level of a unit, or 0 when ground-only. */
export function topLevel(unit: UnitRef): number {
	return unit.ports.reduce((m, p) => (p.kind !== 'core' ? Math.max(m, p.level) : m), 0);
}

/** Returns an order-independent canonical key for a pair of unit or port keys. */
export function pairKey(a: string, b: string): string {
	return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Deterministic 32-bit Mulberry32 PRNG for reproducible replay. */
export function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function addUnitCoreEdges(adj: Map<string, LiveGraphEdge[]>, unit: UnitRef, vCost: number): void {
	const levels = [...new Set([0, ...unit.ports.map((p) => p.level)])].sort((a, b) => a - b);
	for (let i = 1; i < levels.length; i++) {
		const [a, b] = [nodeId(unit.key, levels[i - 1]), nodeId(unit.key, levels[i])];
		const cost = (levels[i] - levels[i - 1]) * vCost;
		pushEdge(adj, a, { to: b, cost });
		pushEdge(adj, b, { to: a, cost });
	}
}

function relaxNeighbors(
	edges: readonly LiveGraphEdge[],
	u: string,
	d: number,
	dist: Map<string, number>,
	prev: Map<string, { readonly from: string; readonly linkKey?: string }>,
	open: [number, string][]
): void {
	for (const e of edges) {
		const nd = d + e.cost;
		if (nd >= (dist.get(e.to) ?? Infinity)) continue;
		dist.set(e.to, nd);
		prev.set(e.to, { from: u, linkKey: e.linkKey });
		open.push([nd, e.to]);
	}
}

function tracePath(
	prev: Map<string, { readonly from: string; readonly linkKey?: string }>,
	goal: string,
	cost: number
): { readonly cost: number; readonly skyKeys: readonly string[] } {
	const skyKeys: string[] = [];
	let cur: string | undefined = goal;
	while (cur) {
		const step = prev.get(cur);
		if (!step) break;
		if (step.linkKey) skyKeys.push(step.linkKey);
		cur = step.from;
	}
	return { cost, skyKeys };
}

function pushEdge(map: Map<string, LiveGraphEdge[]>, key: string, edge: LiveGraphEdge): void {
	const list = map.get(key) ?? [];
	list.push(edge);
	map.set(key, list);
}
