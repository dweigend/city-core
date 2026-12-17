/**
 * Extracts and smooths continuous wide dry street corridors per landmass for the 'spine' pattern.
 * Triage: T1 – CatmullRomCurve3 from three/src/extras/curves/CatmullRomCurve3.js.
 */

import { CatmullRomCurve3 } from 'three/src/extras/curves/CatmullRomCurve3.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { PathPlan } from '../paths/path-plan.ts';
import type { Vec2 } from '../ports.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround } from '../terrain/waterline.ts';
import { rightXZ, unitXZ } from './chord.ts';

type PathEdge = PathPlan['network']['edges'][number];

/** Sampled horizontal spine centerline station with unit right normal and arc distance. */
export interface SpineStation {
	readonly xz: Vec2;
	readonly at: number;
	readonly normal: Vec2;
}

interface Neighbor {
	readonly to: number;
	readonly point: Vec2;
	readonly width: number;
	readonly height: number;
}

const limits = {
	minChainLen: 55,
	maxChainLen: 240,
	sampleStep: 1.6,
	minTurnDot: 0.65,
	subdivideSpan: 10,
	maxSeeds: 64,
	maxCandidates: 32
} as const;

/** Groups open dry street edges wide enough for a spine by landmass index in ascending order. */
export function groupLandEdges(
	pathPlan: PathPlan,
	surface: TerrainSurface,
	minWidth: number
): Map<number, PathEdge[]> {
	const byLand = new Map<number, PathEdge[]>();
	for (const e of pathPlan.network.edges) {
		if (!e.open || e.rank === 'bridge' || e.from.land < 0 || e.from.land !== e.to.land) continue;
		const w = pathPlan.widths[e.index];
		if (
			w.left + w.right < minWidth ||
			!isEdgeDry(surface, e.from.point, e.to.point, minWidth * 0.5)
		)
			continue;
		const list = byLand.get(e.from.land) ?? [];
		list.push(e);
		byLand.set(e.from.land, list);
	}
	return new Map([...byLand.entries()].sort((a, b) => a[0] - b[0]));
}

/** Traces and ranks smooth continuous street chains for one landmass. */
export function findSpineCorridors(
	edges: readonly PathEdge[],
	pathPlan: PathPlan,
	surface: TerrainSurface
): readonly (readonly Vec2[])[] {
	const { adj, pos, hts } = buildAdjacency(edges, pathPlan, surface);
	const seeds = [...adj.keys()].sort(
		(a, b) => (adj.get(a)?.length ?? 0) - (adj.get(b)?.length ?? 0)
	);
	const found: { readonly points: readonly Vec2[]; readonly length: number }[] = [];
	const seen = new Set<string>();
	for (const start of seeds) {
		const chain = traceSmoothChain(start, adj, pos, hts);
		if (!chain || chain.length < limits.minChainLen) continue;
		const [a, b] = [chain.ids[0], chain.ids[chain.ids.length - 1]];
		const sig = `${Math.min(a, b)}:${Math.max(a, b)}`;
		if (seen.has(sig)) continue;
		seen.add(sig);
		found.push({ points: chain.points, length: chain.length });
		if (found.length >= limits.maxSeeds) break;
	}
	return found
		.sort((a, b) => b.length - a.length)
		.slice(0, limits.maxCandidates)
		.map((item) => item.points);
}

/** Resamples a raw XZ polyline into street-hugging smooth stations via CatmullRomCurve3 (T1). */
export function resampleSpineXZ(raw: readonly Vec2[]): readonly SpineStation[] {
	const curve = new CatmullRomCurve3(
		densifyPolyline(raw).map(([x, z]) => new Vector3(x, 0, z)),
		false,
		'centripetal'
	);
	const pts = curve.getSpacedPoints(Math.max(8, Math.ceil(curve.getLength() / limits.sampleStep)));
	const out: SpineStation[] = [];
	let at = 0;
	for (let i = 0; i < pts.length; i++) {
		if (i > 0) at += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
		const prev = pts[Math.max(0, i - 1)];
		const next = pts[Math.min(pts.length - 1, i + 1)];
		const [tx, tz] = unitXZ(next.x - prev.x, next.z - prev.z);
		out.push({ xz: [pts[i].x, pts[i].z], at, normal: rightXZ(tx, tz) });
	}
	return out;
}

function buildAdjacency(edges: readonly PathEdge[], pathPlan: PathPlan, surface: TerrainSurface) {
	const adj = new Map<number, Neighbor[]>();
	const pos = new Map<number, Vec2>();
	const hts = new Map<number, number>();
	for (const e of edges) {
		const w = pathPlan.widths[e.index];
		const width = w.left + w.right;
		const [hf, ht] = [
			sampleGround(surface, e.from.point).height,
			sampleGround(surface, e.to.point).height
		];
		pos.set(e.from.index, e.from.point);
		pos.set(e.to.index, e.to.point);
		hts.set(e.from.index, hf);
		hts.set(e.to.index, ht);
		pushAdj(adj, e.from.index, { to: e.to.index, point: e.to.point, width, height: ht });
		pushAdj(adj, e.to.index, { to: e.from.index, point: e.from.point, width, height: hf });
	}
	return { adj, pos, hts };
}

function isEdgeDry(surface: TerrainSurface, a: Vec2, b: Vec2, half: number): boolean {
	const [tx, tz] = unitXZ(b[0] - a[0], b[1] - a[1]);
	const [nx, nz] = rightXZ(tx, tz);
	const o = half + 0.8;
	const mid: Vec2 = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
	return [a, b, mid].every(
		(p) =>
			sampleGround(surface, p).gap >= 0 &&
			sampleGround(surface, [p[0] + nx * o, p[1] + nz * o]).gap >= 0 &&
			sampleGround(surface, [p[0] - nx * o, p[1] - nz * o]).gap >= 0
	);
}

function densifyPolyline(raw: readonly Vec2[]): Vec2[] {
	const out: Vec2[] = [raw[0]];
	for (let i = 1; i < raw.length; i++) {
		const [a, b] = [raw[i - 1], raw[i]];
		const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / limits.subdivideSpan));
		for (let k = 1; k <= n; k++)
			out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
	}
	return out;
}

function traceSmoothChain(
	start: number,
	adj: Map<number, Neighbor[]>,
	pos: Map<number, Vec2>,
	hts: Map<number, number>
): { readonly ids: number[]; readonly points: Vec2[]; readonly length: number } | null {
	const origin = pos.get(start);
	if (!origin) return null;
	const ids = [start];
	const points: Vec2[] = [origin];
	const visited = new Set<number>([start]);
	let dir: Vec2 | null = null;
	let length = 0;
	while (length < limits.maxChainLen) {
		const curId = ids[ids.length - 1];
		const cur = points[points.length - 1];
		const next = pickNextNeighbor(adj.get(curId) ?? [], visited, cur, hts.get(curId) ?? 0, dir);
		if (!next) break;
		const seg = Math.hypot(next.point[0] - cur[0], next.point[1] - cur[1]);
		if (seg < 1e-3) break;
		dir = unitXZ(next.point[0] - cur[0], next.point[1] - cur[1]);
		ids.push(next.to);
		points.push(next.point);
		visited.add(next.to);
		length += seg;
	}
	return points.length >= 3 ? { ids, points, length } : null;
}

function pickNextNeighbor(
	list: readonly Neighbor[],
	visited: ReadonlySet<number>,
	cur: Vec2,
	curH: number,
	dir: Vec2 | null
): Neighbor | null {
	let best: Neighbor | null = null;
	let bestScore = -Infinity;
	for (const item of list) {
		if (visited.has(item.to)) continue;
		const [dx, dz] = unitXZ(item.point[0] - cur[0], item.point[1] - cur[1]);
		const dot = dir ? dx * dir[0] + dz * dir[1] : 1;
		if (dir && dot < limits.minTurnDot) continue;
		const score = dot * 4 + item.width * 0.15 - Math.abs(item.height - curH) * 0.45;
		if (score > bestScore) [bestScore, best] = [score, item];
	}
	return best;
}

function pushAdj(map: Map<number, Neighbor[]>, key: number, value: Neighbor): void {
	const list = map.get(key) ?? [];
	list.push(value);
	map.set(key, list);
}
